import * as cdk from 'aws-cdk-lib/core';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as targets from 'aws-cdk-lib/aws-route53-targets';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import * as path from 'path';
import { Construct } from 'constructs';

export interface WebStackProps extends cdk.StackProps {
  domainName: string;
  hostedZoneId: string;
  certificate: acm.ICertificate;
  /** The directory whose files are the website */
  webDir: string;
}

/**
 * The website: a private S3 bucket behind CloudFront, at amiget.org and
 * www.amiget.org.
 *
 * Served over plain HTTP. Amigas without AmiSSL cannot do HTTPS, and with
 * it a handshake takes seconds on a 68020, so HTTP is never redirected.
 */
export class WebStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: WebStackProps) {
    super(scope, id, props);

    const names = [props.domainName, `www.${props.domainName}`];

    const bucket = new s3.Bucket(this, 'Site', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true, // between CloudFront and S3, not for visitors
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    // www.amiget.org/x -> 301 http://amiget.org/x (the query kept). Always
    // to http: that is the site's address, also from https://www.
    const wwwRedirect = new cloudfront.Function(this, 'WwwRedirect', {
      comment: `www.${props.domainName} -> ${props.domainName}`,
      runtime: cloudfront.FunctionRuntime.JS_2_0,
      code: cloudfront.FunctionCode.fromInline(`
function handler(event) {
  var r = event.request;
  var host = r.headers.host ? r.headers.host.value.toLowerCase() : '';
  if (host.indexOf('www.') !== 0) return r;
  var q = [];
  for (var k in r.querystring) {
    var v = r.querystring[k];
    var all = v.multiValue ? v.multiValue : [v];
    for (var i = 0; i < all.length; i++)
      q.push(all[i].value === '' ? k : k + '=' + all[i].value);
  }
  return {
    statusCode: 301,
    statusDescription: 'Moved Permanently',
    headers: { location: { value: 'http://${props.domainName}' + r.uri + (q.length ? '?' + q.join('&') : '') } }
  };
}`),
    });

    const distribution = new cloudfront.Distribution(this, 'Distribution', {
      comment: `${props.domainName} website`,
      domainNames: names,
      certificate: props.certificate,
      defaultRootObject: 'index.html',
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100, // North America, Europe
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
        // Plain HTTP, no redirect to HTTPS (overrides the cdk.json default)
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.ALLOW_ALL,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        functionAssociations: [{
          function: wwwRedirect,
          eventType: cloudfront.FunctionEventType.VIEWER_REQUEST,
        }],
      },
      // A missing file: the site's own 404 page with a 404 status. The bucket
      // is private, so S3 answers 403 for a missing file, not 404.
      errorResponses: [403, 404].map(httpStatus => ({
        httpStatus,
        responseHttpStatus: 404,
        responsePagePath: '/404.html',
        ttl: cdk.Duration.minutes(5),
      })),
    });

    // The pages. download/ is left to the deployment below: excluded here
    // from the upload and from pruning.
    new s3deploy.BucketDeployment(this, 'Deploy', {
      sources: [s3deploy.Source.asset(props.webDir, {
        exclude: ['.git', '.gitignore', '*.md', 'download'],
      })],
      destinationBucket: bucket,
      exclude: ['download/*'],
      distribution,
      distributionPaths: ['/*'],
    });

    // The programs (LhA archives), served over plain HTTP like the pages so
    // that Amigas without AmiSSL can fetch them. Sent as files to save, not
    // to show: browsers on the Amiga map types to viewers.
    new s3deploy.BucketDeployment(this, 'DeployDownloads', {
      sources: [s3deploy.Source.asset(path.join(props.webDir, 'download'))],
      destinationBucket: bucket,
      destinationKeyPrefix: 'download/',
      contentType: 'application/octet-stream',
      contentDisposition: 'attachment',
      distribution,
      distributionPaths: ['/download/*'],
    });

    const zone = route53.HostedZone.fromHostedZoneAttributes(this, 'Zone', {
      hostedZoneId: props.hostedZoneId,
      zoneName: props.domainName,
    });
    const target = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution));
    names.forEach((name, i) => {
      const recordName = i === 0 ? props.domainName : name;
      new route53.ARecord(this, `A${i}`, { zone, recordName, target });
      new route53.AaaaRecord(this, `Aaaa${i}`, { zone, recordName, target });
    });

    new cdk.CfnOutput(this, 'Url', { value: `http://${props.domainName}/` });
    new cdk.CfnOutput(this, 'DistributionDomain', { value: distribution.distributionDomainName });
    new cdk.CfnOutput(this, 'Bucket', { value: bucket.bucketName });
  }
}

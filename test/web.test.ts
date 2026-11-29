import * as path from 'path';
import * as cdk from 'aws-cdk-lib/core';
import { Template } from 'aws-cdk-lib/assertions';
import { CertificateStack } from '../lib/certificate-stack';
import { WebStack } from '../lib/web-stack';

function synth() {
  const app = new cdk.App();
  const cert = new CertificateStack(app, 'Cert', {
    env: { account: '111111111111', region: 'us-east-1' },
    crossRegionReferences: true,
    domainName: 'amiget.org',
    hostedZoneId: 'Z123',
  });
  const web = new WebStack(app, 'Web', {
    env: { account: '111111111111', region: 'eu-north-1' },
    crossRegionReferences: true,
    domainName: 'amiget.org',
    hostedZoneId: 'Z123',
    certificate: cert.certificate,
    webDir: path.join(__dirname, 'site'),
  });
  return Template.fromStack(web);
}

test('plain HTTP is served, never redirected to HTTPS', () => {
  synth().hasResourceProperties('AWS::CloudFront::Distribution', {
    DistributionConfig: {
      Aliases: ['amiget.org', 'www.amiget.org'],
      DefaultRootObject: 'index.html',
      DefaultCacheBehavior: { ViewerProtocolPolicy: 'allow-all' },
    },
  });
});

test('www redirects to the apex over http', () => {
  const t = synth();
  const fns = t.findResources('AWS::CloudFront::Function');
  const code: string = Object.values(fns)[0].Properties.FunctionCode;
  expect(code).toContain("'http://amiget.org' + r.uri");
  expect(code).toContain('statusCode: 301');
  t.hasResourceProperties('AWS::CloudFront::Distribution', {
    DistributionConfig: {
      DefaultCacheBehavior: {
        FunctionAssociations: [{ EventType: 'viewer-request' }],
      },
    },
  });
});

test('the redirect function: www to the apex, path and query kept', () => {
  const fns = synth().findResources('AWS::CloudFront::Function');
  const code: string = Object.values(fns)[0].Properties.FunctionCode;
  const handler = new Function(`${code}; return handler;`)();
  const req = (host: string, uri: string, querystring: object = {}) =>
    ({ request: { uri, querystring, headers: { host: { value: host } } } });

  const r = handler(req('www.amiget.org', '/velox.html',
    { a: { value: '1' }, b: { value: '', multiValue: [{ value: '' }, { value: '2' }] } }));
  expect(r.statusCode).toBe(301);
  expect(r.headers.location.value).toBe('http://amiget.org/velox.html?a=1&b&b=2');

  expect(handler(req('WWW.amiget.org', '/')).headers.location.value).toBe('http://amiget.org/');

  const apex = req('amiget.org', '/index.html');
  expect(handler(apex)).toBe(apex.request);
});

test('missing files get the 404 page with a 404 status', () => {
  synth().hasResourceProperties('AWS::CloudFront::Distribution', {
    DistributionConfig: {
      CustomErrorResponses: [403, 404].map(code => ({
        ErrorCode: code,
        ResponseCode: 404,
        ResponsePagePath: '/404.html',
      })),
    },
  });
});

test('the bucket is not public', () => {
  synth().hasResourceProperties('AWS::S3::Bucket', {
    PublicAccessBlockConfiguration: {
      BlockPublicAcls: true,
      BlockPublicPolicy: true,
      IgnorePublicAcls: true,
      RestrictPublicBuckets: true,
    },
  });
});

test('both names point at the distribution, over IPv4 and IPv6', () => {
  const t = synth();
  t.resourceCountIs('AWS::Route53::RecordSet', 4);
});

test('downloads are sent as files to save, without pruning the pages', () => {
  const t = synth();
  t.hasResourceProperties('Custom::CDKBucketDeployment', {
    DestinationBucketKeyPrefix: 'download/',
    SystemMetadata: { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment' },
    DistributionPaths: ['/download/*'],
  });
  t.hasResourceProperties('Custom::CDKBucketDeployment', {
    Exclude: ['download/*'],
    DistributionPaths: ['/*'],
  });
});

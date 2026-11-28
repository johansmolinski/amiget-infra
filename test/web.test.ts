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
    webDir: __dirname,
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

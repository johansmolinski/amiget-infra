#!/usr/bin/env node
import * as path from 'path';
import * as cdk from 'aws-cdk-lib/core';
import { CertificateStack } from '../lib/certificate-stack';
import { MailStack } from '../lib/mail-stack';
import { WebStack } from '../lib/web-stack';

const account = '667782209747';
const domainName = 'amiget.org';
const hostedZoneId = 'Z29F8CE5CFMPNL';

const app = new cdk.App();

// CloudFront takes certificates only from us-east-1.
const certificate = new CertificateStack(app, 'AmigetCertificate', {
  env: { account, region: 'us-east-1' },
  crossRegionReferences: true,
  domainName,
  hostedZoneId,
});

new WebStack(app, 'AmigetWeb', {
  env: { account, region: 'eu-north-1' },
  crossRegionReferences: true,
  domainName,
  hostedZoneId,
  certificate: certificate.certificate,
  // The website repository, checked out beside this one.
  webDir: path.join(__dirname, '..', '..', 'web'),
});

new MailStack(app, 'AmigetMail', {
  env: { account, region: 'eu-north-1' },
  domainName,
  hostedZoneId,
});

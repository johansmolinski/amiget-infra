# amiget-infra

AWS infrastructure for amiget.org, as an AWS CDK app in TypeScript.
Account 667782209747, main region eu-north-1.

## Stacks

| Stack | Region | What |
|---|---|---|
| `AmigetCertificate` | us-east-1 | ACM certificate for amiget.org and www (CloudFront takes certificates only from us-east-1) |
| `AmigetWeb` | eu-north-1 | The website: private S3 bucket, CloudFront, Route 53 records; uploads `../web` |
| `AmigetMail` | eu-north-1 | SES domain identity (Easy DKIM, MAIL FROM `mail.amiget.org`), DMARC |

The website is served over **plain HTTP and never redirected to HTTPS**:
Amigas without AmiSSL cannot do HTTPS, and with it a handshake takes
seconds. `cdk.json` defaults CloudFront to redirecting, so `web-stack.ts`
sets `ALLOW_ALL` explicitly, and a test checks it.

## Use

Needs the `amiget` AWS CLI profile, and the website repository checked out
beside this one as `../web`.

    npm install
    npm run build && npm test
    npx cdk diff --profile amiget
    npx cdk deploy AmigetWeb --profile amiget    # publish the website
    npx cdk deploy --all --profile amiget

Deploying `AmigetWeb` uploads the working tree of `../web` (committed or
not) and invalidates CloudFront's cache. `../web/download/` (the programs'
LhA archives) is a separate upload, sent as `application/octet-stream` with
`Content-Disposition: attachment` so that Amiga browsers save the files.

The deploying IAM user only may assume the CDK bootstrap roles
(`cdk-hnb659fds-*`); CDK is bootstrapped in eu-north-1 and us-east-1.

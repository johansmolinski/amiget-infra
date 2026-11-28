import * as cdk from 'aws-cdk-lib/core';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as ses from 'aws-cdk-lib/aws-ses';
import { Construct } from 'constructs';

export interface MailStackProps extends cdk.StackProps {
  domainName: string;
  hostedZoneId: string;
}

/**
 * Sending mail from amiget.org with SES (the opt-in newsletter): the
 * domain verified with Easy DKIM, a custom MAIL FROM domain so that SPF
 * aligns, and a DMARC policy. The DNS records go into Route 53.
 */
export class MailStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: MailStackProps) {
    super(scope, id, props);

    const zone = route53.PublicHostedZone.fromPublicHostedZoneAttributes(this, 'Zone', {
      hostedZoneId: props.hostedZoneId,
      zoneName: props.domainName,
    });

    new ses.EmailIdentity(this, 'Identity', {
      identity: ses.Identity.publicHostedZone(zone),
      mailFromDomain: `mail.${props.domainName}`,
    });

    // Monitoring only (p=none) until the sending is known to be right.
    new route53.TxtRecord(this, 'Dmarc', {
      zone,
      recordName: `_dmarc.${props.domainName}`,
      values: ['v=DMARC1; p=none;'],
    });
  }
}

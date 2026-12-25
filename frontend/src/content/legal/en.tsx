import type { ReactNode } from 'react';
import { HOSTS, LEGAL, LEGAL_ROUTES, isLegalPending } from '@/lib/legal';
import { affiliatedShopNames } from '@/lib/shop/affiliate';
import { Field } from './Field';
import { A, ILink, P, Table, UL, type LegalContent } from './ui';
import { PhotoCreditsTable } from './photos';

const EU_REGION = 'Frankfurt (Germany, European Union)';

/**
 * Legal documents — English version (also served to es/de/it/pt until translated).
 * The French version prevails in case of discrepancy.
 * Publisher details come from `@/lib/legal`. To be reviewed by a legal professional.
 */
export function buildEnContent(locale: string): LegalContent {
  const L = (href: string, children: ReactNode) => (
    <ILink locale={locale} href={href}>
      {children}
    </ILink>
  );
  const contact = <Field value={LEGAL.contactEmail} />;
  const affiliates = affiliatedShopNames();

  return {
    legalNotice: {
      title: 'Legal notice',
      sections: [
        {
          id: 'publisher',
          title: 'Publisher',
          body: (
            <>
              <P>The {LEGAL.serviceName} service (website and application) is published by:</P>
              <UL>
                <li>
                  Company name: <Field value={LEGAL.companyName} />
                </li>
                <li>
                  Legal form and share capital: <Field value={LEGAL.legalForm} />
                </li>
                <li>
                  Registration number (SIREN): <Field value={LEGAL.siren} />
                </li>
                {isLegalPending(LEGAL.vatNumber) ? null : <li>EU VAT number: {LEGAL.vatNumber}</li>}
                <li>
                  Address: <Field value={LEGAL.address} />
                </li>
                <li>
                  Phone: <Field value={LEGAL.phone} />
                </li>
                <li>Email: {contact}</li>
              </UL>
            </>
          ),
        },
        {
          id: 'publication-director',
          title: 'Publication director',
          body: (
            <P>
              <Field value={LEGAL.publicationDirector} />
            </P>
          ),
        },
        {
          id: 'hosting',
          title: 'Hosting',
          body: (
            <UL>
              <li>
                Web interface: {HOSTS.frontend.name}, {HOSTS.frontend.address} —{' '}
                <A href={HOSTS.frontend.website}>{HOSTS.frontend.website}</A>
              </li>
              <li>
                Application server (API): {HOSTS.api.name}, {HOSTS.api.address} — servers located in {EU_REGION} —{' '}
                <A href={HOSTS.api.website}>{HOSTS.api.website}</A>
              </li>
              <li>
                Database: {HOSTS.database.name} — servers located in {EU_REGION} —{' '}
                <A href={HOSTS.database.website}>{HOSTS.database.website}</A>
              </li>
            </UL>
          ),
        },
        {
          id: 'intellectual-property',
          title: 'Intellectual property',
          body: (
            <>
              <P>
                The structure of the service, its code, visual identity, original texts and the {LEGAL.serviceName}{' '}
                name are protected by intellectual property law. Any unauthorised reproduction or representation is
                prohibited.
              </P>
              <P>
                Content from open sources (Wikipedia, Wikidata, GBIF, Open Pet Food Facts, etc.) remains subject to
                its own licences, listed on the {L(LEGAL_ROUTES.sources, 'Sources and licences')} page.
              </P>
            </>
          ),
        },
        {
          id: 'affiliation',
          title: 'Affiliate links',
          body: (
            <P>
              {affiliates.length > 0
                ? `${LEGAL.serviceName} shows affiliate links to ${new Intl.ListFormat('en').format(affiliates)}: they are labelled as such and may earn it a commission, at the same price for you; see the `
                : `${LEGAL.serviceName} does not currently show any affiliate links. If partner links to merchant websites are offered, they are labelled as such and the affiliate programme concerned is named next to them; see the `}
              {L(LEGAL_ROUTES.transparency, 'Transparency and affiliation')} page.
            </P>
          ),
        },
        {
          id: 'report',
          title: 'Contact and reporting illegal content',
          body: (
            <P>
              For any question or to report manifestly illegal content, write to {contact}, stating the address of
              the page concerned and the nature of the content.
            </P>
          ),
        },
        {
          id: 'personal-data',
          title: 'Personal data',
          body: (
            <P>
              The processing of your personal data is described in the {L(LEGAL_ROUTES.privacy, 'privacy policy')}.
              Use of the service is governed by the {L(LEGAL_ROUTES.terms, 'terms of use')}.
            </P>
          ),
        },
      ],
    },

    privacy: {
      title: 'Privacy policy',
      sections: [
        {
          id: 'controller',
          title: '1. Data controller',
          body: (
            <P>
              The data controller is <Field value={LEGAL.companyName} />, <Field value={LEGAL.address} />. For any
              question about your data or to exercise your rights: {contact}.
            </P>
          ),
        },
        {
          id: 'data',
          title: '2. Data we process',
          body: (
            <>
              <P>We only collect the data needed to run the service:</P>
              <UL>
                <li>
                  <strong>Account</strong>: email address, a hash of your password, never the password itself, display
                  language, time zone, version and date of the terms you accepted, dates of creation, update and last
                  activity, subscription flag. If you change your email address, the new one is kept until you confirm
                  it.
                </li>
                <li>
                  <strong>Signed-in devices</strong>: system and browser, date of last activity, so that you can see
                  your open sessions and close them.
                </li>
                <li>
                  <strong>Progress</strong>: points and grade earned in the service.
                </li>
                <li>
                  <strong>Animals</strong> you record: name, species, date of birth, sex, photos (an image you upload
                  or a web address you enter), notes, group or enclosure, parentage (father, mother), type and number
                  of identification, neutering, distinguishing marks, allergies, reason and date of archiving, care
                  routines and log of completed care.
                </li>
                <li>
                  <strong>Your animals&apos; health tracking</strong>: health record, medications (name, dose,
                  frequency), vaccinations (name, date, booster, batch number, vet), vet appointments (vet, date,
                  place, reason), measurements (weight, height) and breeding (events, partner, number of young).
                </li>
                <li>
                  <strong>Habitat and expenses</strong>, if you record them: aquarium or terrarium readings (date,
                  measurements, water changed, note), habitat workshop projects (name, plan, animal concerned),
                  expenses (amount, currency, category, date, label, animal concerned).
                </li>
                <li>
                  <strong>Lost animal notice</strong>, if you publish one: date and place of the disappearance, message
                  and means of contact that you choose to make public.
                </li>
                <li>
                  <strong>Pet-sitting link</strong>, if you create one: animals and dates, instructions, the first name
                  and phone number you enter, the vet&apos;s name and phone number, care ticked and notes left by the
                  person looking after the animal, date the link was last opened.
                </li>
                <li>
                  <strong>Calendar link</strong>, if you enable it: a fingerprint of the link. The calendar you
                  subscribe receives your animals&apos; names, their care and the dates.
                </li>
                <li>
                  <strong>Notifications</strong>: your preferences, the history of reminders and, if you allow
                  notifications, the technical identifier of your browser (push service address and encryption keys) or
                  of the mobile app (installation token, system, language).
                </li>
                <li>
                  <strong>Ranked quiz rounds</strong>: the questions asked, your answers, your score and the dates of the
                  round. The public ranking shows only your score and a pseudonym assigned automatically (an animal name
                  and a code), never your name or email address. Free rounds are not sent to us.
                </li>
                <li>
                  <strong>Password reset</strong>: a single-use token, valid for one hour.
                </li>
                <li>
                  <strong>Technical and security data</strong>: IP address and request information, used to prevent
                  abuse (rate limiting) and present in the hosting providers&apos; technical logs; technical error
                  reports if error tracking is enabled.
                </li>
              </UL>
              <P>
                <strong>If you have no account.</strong> A person who opens a pet-sitting link sends us the care they
                tick and the notes they write. A person who has seen a lost animal and writes from its public page sends
                us their message and, if they wish, a way to reach them: we email these to the animal&apos;s owner and
                do not keep them.
              </P>
              <P>
                <strong>Services to come.</strong> Two services are not open yet. Once open, the Premium subscription
                will add the product subscribed to, its status, its expiry date and the transaction identifier, never
                your card number. The community, limited to accounts that enable it, will add your username, your profile
                picture, your posts, replies, likes, blocks and reports, and any moderation decisions that concern you.
                Images there are stripped of their metadata, including GPS location.
              </P>
              <P>
                Information about your animals is not health data within the meaning of the GDPR. Please avoid entering
                sensitive information about yourself or other people in free-text fields (notes, reasons, labels). If
                you enter someone&apos;s name or phone number, let them know.
              </P>
            </>
          ),
        },
        {
          id: 'purposes',
          title: '3. Purposes and legal bases',
          body: (
            <Table
              head={['Purpose', 'Legal basis (GDPR, art. 6)']}
              rows={[
                [
                  'Create and manage your account; record and display your animals, their record, their care, their habitat and your expenses',
                  'Performance of the contract (terms of use) — art. 6(1)(b)',
                ],
                [
                  'Send emails required by the service (address confirmation, password, care reminders if you ask for them, account information)',
                  'Performance of the contract — art. 6(1)(b)',
                ],
                [
                  'Mark your ranked quiz rounds and keep the ranking, if you choose to play them',
                  'Performance of the contract — art. 6(1)(b)',
                ],
                [
                  'Provide a pet-sitting link or a calendar link, if you create one',
                  'Performance of the contract, at your request — art. 6(1)(b)',
                ],
                [
                  'Send notifications to your devices',
                  'Consent, given through the browser or phone permission and revocable at any time — art. 6(1)(a)',
                ],
                [
                  'Make an animal’s profile public (sharing by link or QR code)',
                  'Consent: sharing is off by default, enabled and revocable by you — art. 6(1)(a)',
                ],
                [
                  'Publish a lost animal notice and pass on the messages received',
                  'Consent: you choose what is published and withdraw it whenever you want — art. 6(1)(a)',
                ],
                [
                  'Manage the Premium subscription and run the community, once they are open',
                  'Performance of the contract — art. 6(1)(b); accounting obligations and content moderation — art. 6(1)(c) and 6(1)(f)',
                ],
                [
                  'Secure the service, prevent abuse, diagnose errors',
                  'Legitimate interest in keeping the service secure and working — art. 6(1)(f)',
                ],
                ['Respond to requests from authorities and meet our obligations', 'Legal obligation — art. 6(1)(c)'],
              ]}
            />
          ),
        },
        {
          id: 'recipients',
          title: '4. Recipients and processors',
          body: (
            <>
              <P>
                Your data is never sold, rented or used for advertising. It is accessible to the publisher and to the
                following technical processors, strictly for their task:
              </P>
              <Table
                head={['Provider', 'Role', 'Data location']}
                rows={[
                  [HOSTS.frontend.name, 'Web interface hosting', 'Global content delivery network (CDN); US company'],
                  [HOSTS.api.name, 'API hosting', `${EU_REGION}; US company`],
                  [HOSTS.database.name, 'PostgreSQL database', `${EU_REGION}; US company`],
                  ['Functional Software, Inc. (Sentry)', 'Technical error tracking, only if enabled', 'Depends on the Sentry account region; US company'],
                  [<Field key="mail" value={LEGAL.emailProvider} />, 'Delivery of the service’s emails', <Field key="mail-loc" value={LEGAL.emailProviderLocation} />],
                  ['GitHub, Inc.', 'Storage of database backups, encrypted before they are sent: GitHub cannot read them', 'United States'],
                  ['Your browser’s push service (Google, Mozilla, Apple…)', 'Delivery of notifications, if you enable them', 'Depends on the browser vendor'],
                  ['Google (Firebase Cloud Messaging) and Apple (Push Notification service)', 'Delivery of the mobile app’s notifications, if you enable them', 'Worldwide; US companies'],
                  ['RevenueCat, Inc., Apple and Google', 'Premium subscription, once on sale: Apple or Google takes the payment, RevenueCat sends us its status', 'US companies'],
                  ['Cloudflare, Inc.', 'Storage of the community’s images, once it is open', 'US company'],
                ]}
              />
              <P>
                Other people see what you choose to show them: those who have an animal&apos;s public link or QR code, a
                pet-sitting link, or the calendar you subscribe to your care. A record that you export and then hand to
                someone leaves the service: we can no longer withdraw it.
              </P>
              <P>
                Where data may be accessed from a country outside the European Union, the transfer is covered by the
                European Commission&apos;s standard contractual clauses and, where applicable, by the EU–US Data
                Privacy Framework when the provider is certified under it.
              </P>
            </>
          ),
        },
        {
          id: 'external-sources',
          title: '5. External data sources',
          body: (
            <>
              <P>
                Species profiles rely on open services (GBIF, Wikipedia, Wikidata, Species+/CITES, PubMed, Open Pet
                Food Facts, iNaturalist, Encyclopedia of Life). Our server queries them with species names or
                identifiers only: no personal data is sent to them.
              </P>
              <P>
                Some images (for example Open Pet Food Facts product photos) are loaded directly from their source&apos;s
                servers: as with any web resource, your browser then sends them your IP address.
              </P>
              <P>
                If you follow a link to a partner merchant website, you leave {LEGAL.serviceName}: that website
                applies its own privacy and cookie policy. We do not send it any data about you; the
                link only contains our partner identifier.
              </P>
            </>
          ),
        },
        {
          id: 'retention',
          title: '6. Retention periods',
          body: (
            <UL>
              <li>
                Account, animals and related data: for as long as your account exists. They are erased when the account
                is deleted; automatic database backups are overwritten according to their retention cycle (30 days at
                most).
              </li>
              <li>
                Use without an account (guest): your animal and its health record are kept until you create an
                account, delete them, or after 90 days without using the app; they are then erased. If you have allowed
                notifications, you are warned beforehand.
              </li>
              <li>
                Pet-sitting link, with its instructions, notes and ticked care: erased 90 days after the last day of
                sitting, or as soon as you delete it. The link stops working when the sitting ends or when you stop it.
              </li>
              <li>
                Lost animal notice: removed from the public page after 90 days without news from you, erased when you
                report that the animal has been found or withdraw the notice.
              </li>
              <li>Calendar link: until you replace it, disable it or delete your account.</li>
              <li>
                Notification identifier of a device: until you sign out or turn reminders off, and at most 270 days
                without using the mobile app.
              </li>
              <li>
                Reminder history (generated reminders, done or not done): 90 days after the reminder&apos;s scheduled
                date, then erased automatically.
              </li>
              <li>
                Ranked quiz rounds: an unfinished round is erased seven days after it closes, a finished round after 30
                days. Your best round at each level is kept for as long as it counts towards the ranking, 12 months at
                most.
              </li>
              <li>
                Password reset tokens (valid for one hour), email confirmation and email change tokens (valid for 24
                hours): erased automatically no later than two days after they expire.
              </li>
              <li>
                Login tokens: access token valid for 30 minutes and renewal token valid for 30 days (90 days in guest
                mode), renewed on each use and erased from your device on logout. Our servers only keep a fingerprint
                of it, erased 30 days after it expires or is revoked.
              </li>
              <li>Technical and security logs (including IP address): 12 months at most.</li>
              <li>Error reports (if tracking is enabled): 90 days at most.</li>
              <li>
                Community, once open: your content until it or your profile is deleted; handled reports and moderation
                decisions, one year; activity (replies, likes), 90 days; private
                messages, one year after the last message of the conversation, or as soon as both members have deleted it
                or one of them leaves the community. The copy of a reported message is kept as long as the report.
              </li>
            </UL>
          ),
        },
        {
          id: 'trackers',
          title: '7. Cookies and local storage',
          body: (
            <>
              <P>
                {LEGAL.serviceName} uses no advertising cookies, no third-party audience measurement and no social
                media buttons. Only trackers strictly necessary for the service are used; they are exempt from consent
                (article 82 of the French Data Protection Act):
              </P>
              <UL>
                <li>
                  <strong>Sign-in</strong> — <code>token</code> and <code>refreshToken</code>: tokens that keep you
                  signed in; <code>user</code>: a copy of your profile (identifier, email, language, points, grade,
                  subscription flag) for display; <code>parkedGuests</code>: access to an animal tracked without an
                  account on this device, until it is attached to your account.
                </li>
                <li>
                  <strong>Your choices and drafts</strong> — keys starting with <code>captivia.</code> or{' '}
                  <code>captivia:</code>: country, currency, weight unit, group of animals shown, ticked checklists,
                  habitat plan in progress, address of your calendar link, information messages already closed. They are
                  erased when you sign out.
                </li>
                <li>
                  <strong>Device settings</strong> — <code>captivia.theme</code>, <code>captivia.locale</code>,{' '}
                  <code>captivia.installInvite</code> and <code>captivia.community</code>: light or dark theme, language
                  of the mobile app, invitation to install the app already seen, whether the community is open. They stay
                  after you sign out and contain nothing personal.
                </li>
                <li>
                  <strong>Reading offline</strong> — local database <code>captivia-offline</code>: a copy of your
                  records and care, 30 days at most, so that you can read them without a connection. It is erased when
                  you sign out or switch accounts. Public pages you have already opened are also kept by the browser.
                </li>
                <li>
                  <strong>For as long as a tab is open (sessionStorage)</strong> — message to show on the next page,
                  draft post, address typed when signing in and, for the person looking after an animal,{' '}
                  <code>captivia:garde</code>: a copy of the instructions to read again without a connection. All of it
                  disappears when the tab is closed.
                </li>
                <li>
                  <strong>Quiz local storage</strong> — keys starting with <code>captivia:quiz</code>: last free
                  round (in progress or finished), best scores, questions already seen and last settings. They stay on your device until you
                  sign out or, without an account, until you clear the site&apos;s data.
                </li>
                <li>
                  <strong>Local storage for the other games</strong> — keys starting with <code>captivia:habitat-game</code>,{' '}
                  <code>captivia:danger-game</code>, <code>captivia:who-am-i</code> and <code>captivia:daily-question</code>: round
                  in progress, cards and riddles already seen, daily question answered or hidden. They are kept for the same
                  length of time and are not sent to us.
                </li>
                <li>
                  <strong>Mobile app</strong>: reminders scheduled on the phone (animal&apos;s name, care, time), your
                  choice to receive them and the photo you have just taken, until it is saved; erased when you sign out.
                </li>
                <li>
                  <strong>
                    Session cookie <code>NEXT_LOCALE</code>
                  </strong>
                  : remembers the language you chose when it differs from your browser&apos;s; it disappears when you
                  close the browser.
                </li>
              </UL>
            </>
          ),
        },
        {
          id: 'security',
          title: '8. Security',
          body: (
            <P>
              Traffic is encrypted (HTTPS), passwords are stored hashed, access to your data is restricted to your
              account and request rates are limited to prevent abuse. As no measure is absolutely secure, we will
              notify you and the French data protection authority (CNIL) of any data breach as required by the GDPR.
            </P>
          ),
        },
        {
          id: 'rights',
          title: '9. Your rights',
          body: (
            <>
              <P>
                You have the rights of access, rectification, erasure, restriction, objection and portability, the
                right to withdraw your consent at any time and the right to set instructions regarding your data after
                your death.
              </P>
              <UL>
                <li>
                  <strong>Free export</strong> of your data in a machine-readable format (JSON):{' '}
                  {L(LEGAL_ROUTES.accountSettings, 'Account > Profile and security')}.
                </li>
                <li>
                  <strong>Deletion of your account</strong> and all related data:{' '}
                  {L(LEGAL_ROUTES.accountSettings, 'Account > Profile and security')} (see also{' '}
                  {L(LEGAL_ROUTES.accountDeletion, 'Delete my account')}).
                </li>
                <li>Rectification: directly in the service (email address, profile, your animals&apos; records).</li>
                <li>Any other request: {contact}.</li>
              </UL>
              <P>
                These requests are free of charge. We reply within one month, which may be extended by two months for
                complex requests; if we have reasonable doubts about your identity, we may ask for proof.
              </P>
              <P>
                If you believe your rights are not being respected, you may lodge a complaint with the French data
                protection authority (CNIL), 3 place de Fontenoy, TSA 80715, 75334 Paris Cedex 07, France —{' '}
                <A href="https://www.cnil.fr/fr/plaintes">www.cnil.fr/fr/plaintes</A> — or with the supervisory
                authority of your country of residence.
              </P>
            </>
          ),
        },
        {
          id: 'minimum-age',
          title: '10. Minimum age',
          body: (
            <P>
              You must be at least {LEGAL.minimumAge} years old to create an account, the age of digital consent in
              France (article 45 of the French Data Protection Act).
            </P>
          ),
        },
        {
          id: 'changes',
          title: '11. Changes',
          body: (
            <P>
              This policy may change, in particular when features are added. The last update date is shown at the top of the page; in case of a significant change, you will be informed
              in the service or by email.
            </P>
          ),
        },
      ],
    },

    terms: {
      title: 'Terms of use',
      sections: [
        {
          id: 'purpose',
          title: '1. Purpose',
          body: (
            <P>
              These terms of use govern the use of the {LEGAL.serviceName} service, published by{' '}
              <Field value={LEGAL.companyName} /> (see the {L(LEGAL_ROUTES.legalNotice, 'legal notice')}). Creating an
              account implies acceptance of these terms; simply browsing the site requires compliance with them.
            </P>
          ),
        },
        {
          id: 'service',
          title: '2. The service',
          body: (
            <UL>
              <li>
                Free access to species profiles (taxonomy, care, feeding, equipment, regulations), guides, the list of
                dangers, games and a 3D habitat workshop.
              </li>
              <li>
                Tracking your animals: health record, care to do, reminders, calendar, habitat readings and expenses. You
                can try it without an account with one animal; an account keeps it and makes it available on your other
                devices.
              </li>
              <li>
                Optional sharing: public page of an animal, lost animal notice, link for the person looking after it,
                calendar link, export and import of a record.
              </li>
              <li>A shop that may list links to partner merchant websites (affiliate links, labelled as such).</li>
              <li>A Premium subscription and a community, once they are open (articles 13 and 14).</li>
            </UL>
          ),
        },
        {
          id: 'account',
          title: '3. Account and minimum age',
          body: (
            <>
              <P>
                You must be at least {LEGAL.minimumAge} years old to create an account. You agree to provide a valid
                email address, keep your password confidential and tell us about any unauthorised use of your account.
              </P>
              <P>
                You can delete your account at any time, free of charge, from{' '}
                {L(LEGAL_ROUTES.accountSettings, 'Account > Profile and security')}.
              </P>
            </>
          ),
        },
        {
          id: 'vet',
          title: '4. Health information: no substitute for a veterinarian',
          body: (
            <P>
              The information provided (care, feeding, health, medication, dangers, habitat, games, reminders) is
              general and indicative. It is
              not a diagnosis, a prescription or veterinary advice, and does not replace a consultation with a
              veterinarian. If in doubt, if your animal shows symptoms or in an emergency, contact a veterinarian
              without delay. Reminders are an aid: they do not guarantee that care will be given on time.
            </P>
          ),
        },
        {
          id: 'regulations',
          title: '5. Regulations on keeping animals',
          body: (
            <P>
              Regulatory information (CITES status, protection, permits) is provided for guidance only and may be
              incomplete or out of date. It is your responsibility to check the applicable rules with the competent
              authorities before acquiring or keeping an animal — in France, in particular, the order of 8 October 2018
              on keeping non-domestic species.
            </P>
          ),
        },
        {
          id: 'content',
          title: '6. Your content',
          body: (
            <>
              <P>
                You remain the owner of the content you add (photos, notes, information about your animals). You allow
                us to host and display it only to provide the service and, if you enable public sharing, to display it
                to people who have the link, for as long as sharing is active.
              </P>
              <P>
                You warrant that you hold the rights to the photos you upload and you must not publish content that is
                illegal, abusive, infringes third-party rights or contains other people&apos;s personal data without
                their consent.
              </P>
            </>
          ),
        },
        {
          id: 'sharing',
          title: '7. Sharing',
          body: (
            <>
              <P>
                Public sharing of an animal is off by default. When you enable it, anyone with the link or QR code can
                view the information made public. You can disable sharing at any time; the link then stops working.
              </P>
              <P>
                A lost animal notice makes public the place, the message and the means of contact you enter, until you
                withdraw it. A pet-sitting link gives access, on the dates you choose, to the instructions, the care and
                the phone numbers you put in it: give it only to the person concerned. You can stop or replace it at any
                time.
              </P>
            </>
          ),
        },
        {
          id: 'affiliate',
          title: '8. Affiliate links and third-party sites',
          body: (
            <P>
              If partner links to merchant websites are offered, they are labelled as such and may earn
              {LEGAL.serviceName} a commission; the price you pay is the same. Purchases are made directly with the merchant, under its own terms; {LEGAL.serviceName} is not a
              party to the sale. See the {L(LEGAL_ROUTES.transparency, 'Transparency and affiliation')} page.
            </P>
          ),
        },
        {
          id: 'open-data',
          title: '9. Open data',
          body: (
            <P>
              Part of the content comes from open databases (see {L(LEGAL_ROUTES.sources, 'Sources and licences')}).
              Despite our care, this data may contain errors or gaps; please report any inaccuracy to us.
            </P>
          ),
        },
        {
          id: 'availability',
          title: '10. Availability',
          body: (
            <P>
              We strive to keep the service available, without guaranteeing permanent availability. The service may be
              interrupted for maintenance, updates or failures of our providers. We recommend that you export your data
              regularly.
            </P>
          ),
        },
        {
          id: 'liability',
          title: '11. Liability',
          body: (
            <P>
              {LEGAL.serviceName} cannot be held liable for decisions made solely on the basis of information from the
              service, or for damage resulting from use that does not comply with these terms. These limits do not
              apply where the law prohibits them, in particular in case of gross negligence or personal injury, and do
              not deprive consumers of their statutory rights.
            </P>
          ),
        },
        {
          id: 'suspension',
          title: '12. Suspension and termination',
          body: (
            <P>
              In the event of a serious breach of these terms, we may suspend or delete an account, after a reasoned
              notice except in urgent cases (illegal content, security threat). You may stop using the service at any
              time by deleting your account.
            </P>
          ),
        },
        {
          id: 'paid',
          title: '13. Premium subscription',
          body: (
            <>
              <P>
                The service is free for one animal, full health record included. The Premium subscription is optional.
                Once on sale, it can only be taken out in the mobile app, through Apple&apos;s or Google&apos;s in-app
                purchase: the website offers no payment.
              </P>
              <P>
                The price, duration, renewal and cancellation terms and your right of withdrawal are presented before any
                payment. The subscription is managed and cancelled in the settings of your Apple or Google account;
                deleting your {LEGAL.serviceName} account does not cancel it.
              </P>
              <P>
                When the subscription ends, all your data can still be read, exported and deleted. Only the permanent
                public page, adding an animal and editing what belongs to Premium stop.
              </P>
            </>
          ),
        },
        {
          id: 'community',
          title: '14. Community',
          body: (
            <>
              <P>
                Once open, the community is limited to accounts that enable it, confirm that they are at least{' '}
                {LEGAL.minimumAge} years old and accept its rules. Your posts are visible to the other members under your
                username. You allow us to host them and display them in the community, for no other use, until you delete
                them.
              </P>
              <P>
                Any member can report content or a person and block someone. Content reported by several members may be
                hidden automatically until a person reviews it. Content that breaches the rules or the law may be
                removed, and an account suspended from the community. You are notified of every decision and its reasons;
                you can contest it free of charge in the service for six months, then turn to an out-of-court dispute
                settlement body or a court.
              </P>
            </>
          ),
        },
        {
          id: 'changes',
          title: '15. Changes to these terms',
          body: (
            <P>
              We may change these terms. In case of a substantial change, you will be informed in the service or by
              email before it takes effect; if you do not accept it, you may delete your account.
            </P>
          ),
        },
        {
          id: 'law',
          title: '16. Governing law and disputes',
          body: (
            <P>
              These terms are governed by French law. In case of dispute, please first contact us at {contact} to seek
              an amicable solution. Failing that, the dispute will be brought before the competent courts; consumers may
              in particular refer the matter to the court of their place of residence.
            </P>
          ),
        },
      ],
    },

    sources: {
      title: 'Sources and licences',
      sections: [
        {
          id: 'principle',
          title: 'Principle',
          body: (
            <P>
              {LEGAL.serviceName} brings together information from open databases. We thank their contributors. Each
              source keeps its own licence; if you reuse this content, you must comply with the original licence listed
              below.
            </P>
          ),
        },
        {
          id: 'wikipedia',
          title: 'Wikipedia',
          body: (
            <P>
              Excerpts from Wikipedia articles are distributed under the{' '}
              <A href="https://creativecommons.org/licenses/by-sa/4.0/">
                Creative Commons Attribution-ShareAlike 4.0 licence (CC BY-SA 4.0)
              </A>
              . Authors: Wikipedia contributors, whose history can be viewed on each original article. Excerpts may be
              shortened or reformatted; such adaptations are distributed under the same licence.
            </P>
          ),
        },
        {
          id: 'wikidata',
          title: 'Wikidata',
          body: (
            <P>
              Structured data from Wikidata is dedicated to the public domain (
              <A href="https://creativecommons.org/publicdomain/zero/1.0/">CC0 1.0</A>).
            </P>
          ),
        },
        {
          id: 'gbif',
          title: 'GBIF',
          body: (
            <>
              <P>
                Taxonomic and occurrence data comes from the Global Biodiversity Information Facility (
                <A href="https://www.gbif.org">www.gbif.org</A>). Citation: “GBIF.org (2026), GBIF Home Page. Available
                from: https://www.gbif.org”.
              </P>
              <P>
                Each dataset published on GBIF has its own licence (CC0 1.0, CC BY 4.0 or CC BY-NC 4.0) and citation,
                shown on its GBIF page. Conservation statuses come from the IUCN Red List (© IUCN), subject to the
                IUCN terms of use.
              </P>
            </>
          ),
        },
        {
          id: 'opff',
          title: 'Open Pet Food Facts',
          body: (
            <P>
              Food information comes from <A href="https://world.openpetfoodfacts.org">Open Pet Food Facts</A>. The
              database is available under the{' '}
              <A href="https://opendatacommons.org/licenses/odbl/1-0/">Open Database License (ODbL) 1.0</A>, its
              individual contents under the Database Contents License (DbCL) 1.0, and product photos under a Creative
              Commons Attribution-ShareAlike (CC BY-SA) licence.
            </P>
          ),
        },
        {
          id: 'species-plus',
          title: 'Species+ / CITES',
          body: (
            <P>
              CITES status information comes from <A href="https://speciesplus.net">Species+</A>: UNEP-WCMC, The
              Species+ Website, Nairobi, Kenya, compiled by UNEP-WCMC, Cambridge, UK. It is provided for guidance only:
              only the official CITES and European Union texts are authoritative.
            </P>
          ),
        },
        {
          id: 'pubmed',
          title: 'PubMed',
          body: (
            <P>
              Scientific references (titles, authors, journals) come from{' '}
              <A href="https://pubmed.ncbi.nlm.nih.gov">PubMed</A>, a service of the US National Library of Medicine
              (NLM). The NLM does not endorse {LEGAL.serviceName}. The articles themselves remain subject to the rights
              of their authors and publishers: we only display references and links.
            </P>
          ),
        },
        {
          id: 'others',
          title: 'Other sources',
          body: (
            <UL>
              <li>
                <A href="https://www.inaturalist.org">iNaturalist</A>: observations and photos under the licence chosen
                by each observer (CC0, CC BY, CC BY-NC…), with attribution to their author.
              </li>
              <li>
                <A href="https://eol.org">Encyclopedia of Life</A>: licence specific to each item, as stated by EOL.
              </li>
              <li>
                <A href="https://animaldiversity.org">Animal Diversity Web</A> (University of Michigan): suggested reading
                after some quiz questions. None of its text is reproduced.
              </li>
            </UL>
          ),
        },
        {
          id: 'photographs',
          title: 'Photographs',
          body: (
            <>
              <P>
                The animal and nature photographs on this site come from{' '}
                <A href="https://commons.wikimedia.org">Wikimedia Commons</A>. Each licence was checked on the file&apos;s
                own page; none is AI-generated. Every photo is credited where it appears; adaptations of CC BY-SA photos
                are shared under the same licence.
              </P>
              <PhotoCreditsTable lang="en" />
              <P>
                The photographs in the animal quiz come from Wikimedia Commons and iNaturalist; they have been resized and
                converted to WebP. The author and licence appear below each photo, and the full list is on the{' '}
                {L(LEGAL_ROUTES.quizPhotos, 'Quiz photos')} page.
              </P>
            </>
          ),
        },
        {
          id: 'software',
          title: 'Fonts, icons and textures',
          body: (
            <UL>
              <li>Fraunces, IBM Plex Sans and IBM Plex Mono fonts: SIL Open Font License 1.1.</li>
              <li>Lucide icons: ISC licence.</li>
              <li>
                Ground textures in the habitat studio: <A href="https://ambientcg.com">ambientCG</A>, CC0 1.0 (public
                domain), resized and converted to WebP.
              </li>
            </UL>
          ),
        },
        {
          id: 'report',
          title: 'Report a problem',
          body: (
            <P>
              If you notice a missing or incorrect attribution, write to us at {contact} and we will correct it
              promptly.
            </P>
          ),
        },
      ],
    },
  };
}

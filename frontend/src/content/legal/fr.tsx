import type { ReactNode } from 'react';
import { HOSTS, LEGAL, LEGAL_ROUTES, isLegalPending } from '@/lib/legal';
import { affiliatedShopNames } from '@/lib/shop/affiliate';
import { Field } from './Field';
import { A, ILink, P, Table, UL, type LegalContent } from './ui';
import { PhotoCreditsTable } from './photos';

/**
 * Contenu des documents légaux — version française (version de référence).
 * Les informations propres à l'éditeur proviennent de `@/lib/legal`.
 * Document à faire valider par un professionnel du droit.
 */
export function buildFrContent(locale: string): LegalContent {
  const L = (href: string, children: ReactNode) => (
    <ILink locale={locale} href={href}>
      {children}
    </ILink>
  );
  const contact = <Field value={LEGAL.contactEmail} />;
  const affiliates = affiliatedShopNames();

  return {
    legalNotice: {
      title: 'Mentions légales',
      sections: [
        {
          id: 'editeur',
          title: 'Éditeur du service',
          body: (
            <>
              <P>
                Le service {LEGAL.serviceName} (site web et application) est édité par :
              </P>
              <UL>
                <li>
                  Dénomination : <Field value={LEGAL.companyName} />
                </li>
                <li>
                  Forme juridique et capital : <Field value={LEGAL.legalForm} />
                </li>
                <li>
                  Immatriculation (SIREN) : <Field value={LEGAL.siren} />
                </li>
                {isLegalPending(LEGAL.vatNumber) ? null : <li>TVA intracommunautaire : {LEGAL.vatNumber}</li>}
                <li>
                  Adresse : <Field value={LEGAL.address} />
                </li>
                <li>
                  Téléphone : <Field value={LEGAL.phone} />
                </li>
                <li>Courriel : {contact}</li>
              </UL>
            </>
          ),
        },
        {
          id: 'directeur-publication',
          title: 'Directeur de la publication',
          body: (
            <P>
              <Field value={LEGAL.publicationDirector} />
            </P>
          ),
        },
        {
          id: 'hebergement',
          title: 'Hébergement',
          body: (
            <UL>
              <li>
                Interface web : {HOSTS.frontend.name}, {HOSTS.frontend.address} —{' '}
                <A href={HOSTS.frontend.website}>{HOSTS.frontend.website}</A>
              </li>
              <li>
                Serveur applicatif (API) : {HOSTS.api.name}, {HOSTS.api.address} — serveurs situés à{' '}
                {HOSTS.api.region} — <A href={HOSTS.api.website}>{HOSTS.api.website}</A>
              </li>
              <li>
                Base de données : {HOSTS.database.name} — serveurs situés à {HOSTS.database.region} —{' '}
                <A href={HOSTS.database.website}>{HOSTS.database.website}</A>
              </li>
            </UL>
          ),
        },
        {
          id: 'propriete-intellectuelle',
          title: 'Propriété intellectuelle',
          body: (
            <>
              <P>
                La structure du service, son code, sa charte graphique, ses textes originaux et le nom{' '}
                {LEGAL.serviceName} sont protégés par le droit de la propriété intellectuelle. Toute reproduction
                ou représentation non autorisée est interdite.
              </P>
              <P>
                Les contenus issus de sources ouvertes (Wikipédia, Wikidata, GBIF, Open Pet Food Facts, etc.)
                restent soumis à leurs licences respectives, détaillées sur la page{' '}
                {L(LEGAL_ROUTES.sources, 'Sources et licences')}.
              </P>
            </>
          ),
        },
        {
          id: 'affiliation',
          title: 'Affiliation',
          body: (
            <P>
              {affiliates.length > 0
                ? `${LEGAL.serviceName} affiche des liens d’affiliation vers ${new Intl.ListFormat('fr').format(affiliates)} : ils sont signalés comme tels et peuvent lui rapporter une commission, au même prix pour vous ; voir la page `
                : `${LEGAL.serviceName} n’affiche aujourd’hui aucun lien d’affiliation. Si des liens partenaires vers des sites marchands sont proposés, ils sont signalés comme tels, et le programme d’affiliation concerné est nommé à côté ; voir la page `}
              {L(LEGAL_ROUTES.transparency, 'Transparence et affiliation')}.
            </P>
          ),
        },
        {
          id: 'signalement',
          title: 'Contact et signalement de contenu illicite',
          body: (
            <P>
              Pour toute question ou pour signaler un contenu manifestement illicite, écrivez à {contact} en
              précisant l&apos;adresse de la page concernée et la nature du contenu.
            </P>
          ),
        },
        {
          id: 'donnees-personnelles',
          title: 'Données personnelles',
          body: (
            <P>
              Le traitement de vos données personnelles est décrit dans la{' '}
              {L(LEGAL_ROUTES.privacy, 'politique de confidentialité')}. L&apos;utilisation du service est régie
              par les {L(LEGAL_ROUTES.terms, "conditions générales d'utilisation")}.
            </P>
          ),
        },
      ],
    },

    privacy: {
      title: 'Politique de confidentialité',
      sections: [
        {
          id: 'responsable',
          title: '1. Responsable du traitement',
          body: (
            <P>
              Le responsable du traitement est <Field value={LEGAL.companyName} />, <Field value={LEGAL.address} />.
              Pour toute question relative à vos données ou pour exercer vos droits : {contact}.
            </P>
          ),
        },
        {
          id: 'donnees',
          title: '2. Données que nous traitons',
          body: (
            <>
              <P>Nous ne collectons que les données nécessaires au fonctionnement du service :</P>
              <UL>
                <li>
                  <strong>Compte</strong> : adresse e-mail, empreinte (hachage) de votre mot de passe, jamais le
                  mot de passe en clair, langue d&apos;affichage, fuseau horaire, version et date des conditions
                  acceptées, dates de création, de mise à jour et de dernière activité, indicateur
                  d&apos;abonnement. Si vous changez d&apos;adresse, la nouvelle est gardée le temps que vous la
                  confirmiez.
                </li>
                <li>
                  <strong>Appareils connectés</strong> : système et navigateur, date de dernière activité, pour vous
                  montrer vos sessions ouvertes et vous laisser les fermer.
                </li>
                <li>
                  <strong>Progression</strong> : points et grade obtenus dans le service.
                </li>
                <li>
                  <strong>Animaux</strong> que vous enregistrez : nom, espèce, date de naissance, sexe, photos
                  (image que vous importez ou adresse web que vous indiquez), notes, groupe ou enclos, filiation
                  (père, mère), type et numéro d&apos;identification, stérilisation, signes particuliers, allergies,
                  motif et date d&apos;archivage, routines de soins et journal des soins faits.
                </li>
                <li>
                  <strong>Suivi de santé de vos animaux</strong> : carnet de santé, médicaments (nom, dose,
                  fréquence), vaccins (nom, date, rappel, numéro de lot, vétérinaire), rendez-vous vétérinaires
                  (vétérinaire, date, lieu, motif), mesures (poids, taille) et reproduction (événements,
                  partenaire, nombre de petits).
                </li>
                <li>
                  <strong>Habitat et dépenses</strong>, si vous les notez : relevés de l&apos;aquarium ou du terrarium
                  (date, mesures, eau changée, note), projets de l&apos;atelier d&apos;habitat (nom, plan, animal
                  concerné), dépenses (montant, devise, catégorie, date, libellé, animal concerné).
                </li>
                <li>
                  <strong>Avis de recherche</strong>, si vous en publiez un : date et lieu de la disparition, message et
                  moyen de contact que vous choisissez de rendre publics.
                </li>
                <li>
                  <strong>Lien de garde</strong>, si vous en créez un : animaux et dates, consignes, prénom et téléphone
                  que vous indiquez, nom et téléphone du vétérinaire, soins cochés et mots laissés par la personne qui
                  garde l&apos;animal, date de dernière ouverture du lien.
                </li>
                <li>
                  <strong>Lien d&apos;agenda</strong>, si vous l&apos;activez : une empreinte du lien. L&apos;agenda que
                  vous abonnez reçoit les noms de vos animaux, leurs soins et les dates.
                </li>
                <li>
                  <strong>Notifications</strong> : vos préférences, l&apos;historique des rappels et, si vous
                  autorisez les notifications, l&apos;identifiant technique de votre navigateur (adresse du service de
                  notification et clés de chiffrement) ou de l&apos;application mobile (jeton de l&apos;installation,
                  système, langue).
                </li>
                <li>
                  <strong>Parties classées du quiz</strong> : questions posées, vos réponses, votre score et les dates
                  de la partie. Le classement public n&apos;affiche que votre score et un pseudonyme attribué
                  automatiquement (un nom d&apos;animal et un code), sans votre nom ni votre adresse e-mail. Les parties
                  libres ne nous sont pas transmises.
                </li>
                <li>
                  <strong>Réinitialisation du mot de passe</strong> : un jeton à usage unique, valable une heure.
                </li>
                <li>
                  <strong>Données techniques et de sécurité</strong> : adresse IP et informations de requête, utilisées
                  pour limiter les abus (limitation du nombre de requêtes) et présentes dans les journaux techniques
                  des hébergeurs ; rapports d&apos;erreurs techniques si le suivi d&apos;erreurs est activé.
                </li>
              </UL>
              <P>
                <strong>Si vous n&apos;avez pas de compte.</strong> La personne qui ouvre un lien de garde nous transmet
                les soins qu&apos;elle coche et les mots qu&apos;elle écrit. La personne qui a vu un animal perdu et
                écrit depuis sa page publique nous transmet son message et, si elle le souhaite, un moyen de la
                joindre : nous les envoyons par e-mail au propriétaire de l&apos;animal, sans les conserver.
              </P>
              <P>
                <strong>Services à venir.</strong> Deux services ne sont pas encore ouverts. Dès leur ouverture,{' '}
                l&apos;abonnement Premium ajoutera le produit souscrit, son statut, son échéance et
                l&apos;identifiant de la transaction, jamais votre numéro de carte. La communauté, réservée aux
                comptes qui l&apos;activent, ajoutera votre pseudonyme, votre photo de profil, vos publications,
                réponses, mentions « j&apos;aime », blocages et signalements, ainsi que les décisions de modération
                qui vous concernent. Les images y sont débarrassées de leurs métadonnées, position GPS comprise.
              </P>
              <P>
                Les informations sur vos animaux ne sont pas des données de santé au sens du RGPD. Évitez toutefois
                d&apos;inscrire dans les champs libres (notes, motifs, libellés) des informations sensibles vous
                concernant ou concernant d&apos;autres personnes. Si vous indiquez le nom ou le téléphone de
                quelqu&apos;un, prévenez cette personne.
              </P>
            </>
          ),
        },
        {
          id: 'finalites',
          title: '3. Finalités et bases légales',
          body: (
            <Table
              head={['Finalité', 'Base légale (RGPD, art. 6)']}
              rows={[
                [
                  'Créer et gérer votre compte, enregistrer et afficher vos animaux, leur carnet, leurs soins, leur habitat et vos dépenses',
                  'Exécution du contrat (CGU) — art. 6.1.b',
                ],
                [
                  'Envoyer les e-mails nécessaires au service (confirmation d’adresse, mot de passe, rappels de soins si vous les demandez, informations sur le compte)',
                  'Exécution du contrat — art. 6.1.b',
                ],
                [
                  'Corriger vos parties classées du quiz et tenir le classement, si vous choisissez d’y jouer',
                  'Exécution du contrat — art. 6.1.b',
                ],
                [
                  'Fournir un lien de garde ou un lien d’agenda, si vous en créez un',
                  'Exécution du contrat, à votre demande — art. 6.1.b',
                ],
                [
                  'Envoyer des notifications sur vos appareils',
                  'Consentement, donné via l’autorisation du navigateur ou du téléphone et retirable à tout moment — art. 6.1.a',
                ],
                [
                  'Rendre publique la fiche d’un animal (partage par lien ou QR code)',
                  'Consentement : partage désactivé par défaut, activé et révocable par vous — art. 6.1.a',
                ],
                [
                  'Publier un avis de recherche et vous relayer les messages reçus',
                  'Consentement : vous choisissez ce qui est publié et le retirez quand vous voulez — art. 6.1.a',
                ],
                [
                  'Gérer l’abonnement Premium et tenir le service de communauté, dès leur ouverture',
                  'Exécution du contrat — art. 6.1.b ; obligations comptables et modération des contenus — art. 6.1.c et 6.1.f',
                ],
                [
                  'Sécuriser le service, prévenir les abus, diagnostiquer les erreurs',
                  'Intérêt légitime à assurer la sécurité et le bon fonctionnement du service — art. 6.1.f',
                ],
                ['Répondre aux demandes des autorités et respecter nos obligations', 'Obligation légale — art. 6.1.c'],
              ]}
            />
          ),
        },
        {
          id: 'destinataires',
          title: '4. Destinataires et sous-traitants',
          body: (
            <>
              <P>
                Vos données ne sont ni vendues, ni louées, ni utilisées à des fins publicitaires. Elles sont
                accessibles à l&apos;éditeur et aux sous-traitants techniques suivants, dans la limite de leur mission :
              </P>
              <Table
                head={['Prestataire', 'Rôle', 'Localisation des données']}
                rows={[
                  [HOSTS.frontend.name, 'Hébergement de l’interface web', 'Réseau mondial de diffusion (CDN) ; société établie aux États-Unis'],
                  [HOSTS.api.name, 'Hébergement de l’API', `${HOSTS.api.region} ; société établie aux États-Unis`],
                  [HOSTS.database.name, 'Base de données PostgreSQL', `${HOSTS.database.region} ; société établie aux États-Unis`],
                  ['Functional Software, Inc. (Sentry)', 'Suivi des erreurs techniques, uniquement s’il est activé', 'Selon la région du compte Sentry ; société établie aux États-Unis'],
                  [<Field key="mail" value={LEGAL.emailProvider} />, 'Envoi des e-mails du service', <Field key="mail-loc" value={LEGAL.emailProviderLocation} />],
                  ['GitHub, Inc.', 'Conservation des sauvegardes de la base, chiffrées avant l’envoi : GitHub ne peut pas les lire', 'États-Unis'],
                  ['Service push de votre navigateur (Google, Mozilla, Apple…)', 'Acheminement des notifications, si vous les activez', 'Selon l’éditeur du navigateur'],
                  ['Google (Firebase Cloud Messaging) et Apple (Push Notification service)', 'Acheminement des notifications de l’application mobile, si vous les activez', 'Monde ; sociétés établies aux États-Unis'],
                  ['RevenueCat, Inc., Apple et Google', 'Abonnement Premium, dès sa mise en vente : Apple ou Google encaisse le paiement, RevenueCat nous transmet le statut', 'Sociétés établies aux États-Unis'],
                  ['Cloudflare, Inc.', 'Stockage des images de la communauté, dès son ouverture', 'Société établie aux États-Unis'],
                ]}
              />
              <P>
                D&apos;autres personnes voient ce que vous choisissez de leur montrer : celles qui ont le lien public ou
                le QR code d&apos;un animal, un lien de garde, ou l&apos;agenda auquel vous abonnez vos soins. Un
                carnet que vous exportez puis remettez à quelqu&apos;un sort du service : nous ne pouvons plus le
                retirer.
              </P>
              <P>
                Lorsque des données peuvent être accessibles depuis un pays situé hors de l&apos;Union européenne,
                ce transfert est encadré par les clauses contractuelles types de la Commission européenne et, le cas
                échéant, par le cadre de protection des données UE–États-Unis (Data Privacy Framework) lorsque le
                prestataire y est certifié.
              </P>
            </>
          ),
        },
        {
          id: 'sources-tierces',
          title: '5. Sources de données externes',
          body: (
            <>
              <P>
                Les fiches d&apos;espèces s&apos;appuient sur des services ouverts (GBIF, Wikipédia, Wikidata,
                Species+/CITES, PubMed, Open Pet Food Facts, iNaturalist, Encyclopedia of Life). Notre serveur les
                interroge avec des noms ou identifiants d&apos;espèces uniquement : aucune donnée personnelle ne leur
                est transmise.
              </P>
              <P>
                Certaines images (par exemple les photos de produits d&apos;Open Pet Food Facts) sont chargées
                directement depuis les serveurs de leur source : comme pour toute ressource web, votre navigateur
                leur communique alors votre adresse IP.
              </P>
              <P>
                Si vous suivez un lien vers un site marchand partenaire, vous quittez {LEGAL.serviceName} : ce site
                applique sa propre politique de confidentialité et de cookies. Nous ne
                lui transmettons aucune donnée vous concernant ; le lien contient seulement notre identifiant de
                partenaire.
              </P>
            </>
          ),
        },
        {
          id: 'conservation',
          title: '6. Durées de conservation',
          body: (
            <UL>
              <li>
                Compte, animaux et données associées : tant que votre compte existe. Ils sont effacés lors de la
                suppression du compte ; les sauvegardes automatiques de la base sont écrasées selon leur cycle de
                rétention (30 jours au plus).
              </li>
              <li>
                Utilisation sans compte (invité) : votre animal et son carnet sont conservés jusqu&apos;à la création
                d&apos;un compte, leur suppression, ou après 90 jours sans utilisation de l&apos;application ; ils sont
                alors effacés. Si vous avez autorisé les notifications, nous vous prévenons avant.
              </li>
              <li>
                Lien de garde, avec ses consignes, ses mots et ses soins cochés : effacé 90 jours après le dernier jour
                de garde, ou dès que vous l&apos;effacez. Le lien cesse de fonctionner à la fin de la garde ou quand vous
                l&apos;arrêtez.
              </li>
              <li>
                Avis de recherche : retiré de la page publique après 90 jours sans nouvelle de votre part, effacé quand
                vous indiquez que l&apos;animal est retrouvé ou retirez l&apos;avis.
              </li>
              <li>Lien d&apos;agenda : jusqu&apos;à ce que vous le remplaciez, le désactiviez ou supprimiez votre compte.</li>
              <li>
                Identifiant de notification d&apos;un appareil : jusqu&apos;à votre déconnexion ou la coupure des rappels,
                et 270 jours au plus sans utilisation de l&apos;application mobile.
              </li>
              <li>
                Historique des rappels (rappels générés, faits ou non faits) : 90 jours après la date prévue du
                rappel, puis effacé automatiquement.
              </li>
              <li>
                Parties classées du quiz : une partie non terminée est effacée sept jours après sa clôture, une partie
                terminée après 30 jours. Votre meilleure partie à chaque niveau est conservée tant qu&apos;elle compte dans
                le classement, 12 mois au plus.
              </li>
              <li>
                Jetons de réinitialisation du mot de passe (valables une heure), de confirmation et de changement
                d&apos;adresse e-mail (valables 24 heures) : effacés automatiquement au plus tard deux jours après leur
                expiration.
              </li>
              <li>
                Jetons de connexion : jeton d&apos;accès valable 30 minutes et jeton de renouvellement valable 30 jours
                (90 jours en mode invité), renouvelé à chaque utilisation et effacé de votre appareil à la
                déconnexion. Nos serveurs n&apos;en conservent qu&apos;une empreinte, effacée 30 jours après son
                expiration ou sa révocation.
              </li>
              <li>Journaux techniques et de sécurité (dont l&apos;adresse IP) : 12 mois au plus.</li>
              <li>Rapports d&apos;erreurs (si le suivi est activé) : 90 jours au plus.</li>
              <li>
                Communauté, dès son ouverture : vos contenus jusqu&apos;à leur suppression ou celle de votre profil ;
                signalements traités et décisions de modération, un an ; activité (réponses, mentions « j&apos;aime »),
                90 jours ; messages privés, un an après le dernier message de la conversation, ou dès que les deux
                membres l&apos;ont supprimée ou que l&apos;un d&apos;eux quitte la communauté. La copie d&apos;un message signalé suit le délai du
                signalement.
              </li>
            </UL>
          ),
        },
        {
          id: 'traceurs',
          title: '7. Cookies et stockage local',
          body: (
            <>
              <P>
                {LEGAL.serviceName} n&apos;utilise aucun cookie publicitaire, aucun outil de mesure d&apos;audience
                tiers et aucun bouton de réseau social. Seuls des traceurs strictement nécessaires au service sont
                utilisés ; ils sont dispensés de consentement (article 82 de la loi Informatique et Libertés) :
              </P>
              <UL>
                <li>
                  <strong>Connexion</strong> — <code>token</code> et <code>refreshToken</code> : jetons qui vous
                  maintiennent connecté ; <code>user</code> : copie de votre profil (identifiant, e-mail, langue, points,
                  grade, indicateur d&apos;abonnement) pour l&apos;affichage ; <code>parkedGuests</code> : accès à un
                  animal suivi sans compte sur cet appareil, tant qu&apos;il n&apos;est pas rattaché à votre compte.
                </li>
                <li>
                  <strong>Vos choix et brouillons</strong> — clés commençant par <code>captivia.</code> ou{' '}
                  <code>captivia:</code> : pays, devise, unité de poids, groupe d&apos;animaux affiché, listes de
                  contrôle cochées, plan d&apos;habitat en cours, adresse de votre lien d&apos;agenda, messages
                  d&apos;information déjà fermés. Ils sont effacés à la déconnexion.
                </li>
                <li>
                  <strong>Réglages de l&apos;appareil</strong> — <code>captivia.theme</code>,{' '}
                  <code>captivia.locale</code>, <code>captivia.installInvite</code> et{' '}
                  <code>captivia.community</code> : thème clair ou sombre, langue de l&apos;application mobile,
                  invitation à installer l&apos;application déjà vue, ouverture de la communauté. Ils restent après la
                  déconnexion et ne contiennent rien de personnel.
                </li>
                <li>
                  <strong>Consultation sans réseau</strong> — base locale <code>captivia-offline</code> : copie de vos
                  carnets et de vos soins, 30 jours au plus, pour les lire sans connexion. Elle est effacée à la
                  déconnexion et au changement de compte. Les pages publiques déjà ouvertes sont aussi gardées par le
                  navigateur.
                </li>
                <li>
                  <strong>Le temps d&apos;un onglet (sessionStorage)</strong> — message à afficher sur la page suivante,
                  brouillon de publication, adresse saisie à la connexion et, pour la personne qui garde un animal,{' '}
                  <code>captivia:garde</code> : copie des consignes pour les relire sans réseau. Tout disparaît à la
                  fermeture de l&apos;onglet.
                </li>
                <li>
                  <strong>Stockage local du quiz</strong> — clés commençant par <code>captivia:quiz</code> : dernière
                  partie libre (en cours ou terminée), meilleurs scores, questions déjà vues et derniers réglages. Ces éléments restent sur votre
                  appareil jusqu&apos;à votre déconnexion ou, sans compte, jusqu&apos;à ce que vous effaciez les données du site.
                </li>
                <li>
                  <strong>Stockage local des autres jeux</strong> — clés commençant par <code>captivia:habitat-game</code>,{' '}
                  <code>captivia:danger-game</code>, <code>captivia:who-am-i</code> et <code>captivia:daily-question</code> : partie en
                  cours, cartes et énigmes déjà vues, question du jour répondue ou masquée. Ils suivent la même durée et ne nous
                  sont pas envoyés.
                </li>
                <li>
                  <strong>Application mobile</strong> : les rappels programmés sur le téléphone (nom de l&apos;animal, soin,
                  heure), votre choix de les recevoir et la photo que vous venez de prendre, le temps de
                  l&apos;enregistrer ; effacés à la déconnexion.
                </li>
                <li>
                  <strong>Cookie de session <code>NEXT_LOCALE</code></strong> : mémorise la langue que vous avez
                  choisie lorsqu&apos;elle diffère de celle de votre navigateur ; il disparaît à la fermeture du
                  navigateur.
                </li>
              </UL>
            </>
          ),
        },
        {
          id: 'securite',
          title: '8. Sécurité',
          body: (
            <P>
              Les échanges sont chiffrés (HTTPS), les mots de passe sont stockés sous forme hachée, l&apos;accès à
              vos données est limité à votre compte et le nombre de requêtes est limité pour prévenir les abus.
              Aucune mesure n&apos;offrant une sécurité absolue, nous vous notifierons ainsi que la CNIL de toute
              violation de données dans les conditions prévues par le RGPD.
            </P>
          ),
        },
        {
          id: 'droits',
          title: '9. Vos droits',
          body: (
            <>
              <P>
                Vous disposez des droits d&apos;accès, de rectification, d&apos;effacement, de limitation,
                d&apos;opposition, de portabilité, du droit de retirer votre consentement à tout moment et du droit
                de définir des directives sur le sort de vos données après votre décès.
              </P>
              <UL>
                <li>
                  <strong>Export gratuit</strong> de vos données dans un format lisible par machine (JSON) :{' '}
                  {L(LEGAL_ROUTES.accountSettings, 'Compte > Profil et sécurité')}.
                </li>
                <li>
                  <strong>Suppression de votre compte</strong> et de toutes les données associées :{' '}
                  {L(LEGAL_ROUTES.accountSettings, 'Compte > Profil et sécurité')} (voir aussi{' '}
                  {L(LEGAL_ROUTES.accountDeletion, 'Supprimer mon compte')}).
                </li>
                <li>
                  Rectification : directement dans le service (adresse e-mail, profil, fiches de vos animaux).
                </li>
                <li>Toute autre demande : {contact}.</li>
              </UL>
              <P>
                Ces démarches sont gratuites. Nous répondons dans un délai d&apos;un mois, prolongeable de deux mois
                pour les demandes complexes ; en cas de doute raisonnable sur votre identité, un justificatif
                peut vous être demandé.
              </P>
              <P>
                Si vous estimez que vos droits ne sont pas respectés, vous pouvez introduire une réclamation auprès de
                la Commission nationale de l&apos;informatique et des libertés (CNIL), 3 place de Fontenoy, TSA 80715,
                75334 Paris Cedex 07 — <A href="https://www.cnil.fr/fr/plaintes">www.cnil.fr/fr/plaintes</A>.
              </P>
            </>
          ),
        },
        {
          id: 'mineurs',
          title: '10. Âge minimum',
          body: (
            <P>
              La création d&apos;un compte est réservée aux personnes âgées d&apos;au moins {LEGAL.minimumAge} ans,
              âge du consentement numérique en France (article 45 de la loi Informatique et Libertés).
            </P>
          ),
        },
        {
          id: 'modifications',
          title: '11. Modifications',
          body: (
            <P>
              Cette politique peut évoluer, notamment lors de l&apos;ajout de fonctionnalités. La date de dernière mise à jour figure en haut de la page ; en cas de changement
              important, vous en serez informé dans le service ou par e-mail.
            </P>
          ),
        },
      ],
    },

    terms: {
      title: "Conditions générales d'utilisation",
      sections: [
        {
          id: 'objet',
          title: '1. Objet',
          body: (
            <P>
              Les présentes conditions générales d&apos;utilisation (CGU) régissent l&apos;utilisation du service{' '}
              {LEGAL.serviceName}, édité par <Field value={LEGAL.companyName} /> (voir les{' '}
              {L(LEGAL_ROUTES.legalNotice, 'mentions légales')}). La création d&apos;un compte vaut acceptation des
              CGU ; la simple consultation du site implique leur respect.
            </P>
          ),
        },
        {
          id: 'service',
          title: '2. Description du service',
          body: (
            <UL>
              <li>
                Consultation gratuite de fiches d&apos;espèces (taxonomie, soins, alimentation, matériel,
                réglementation), de guides, de la liste des dangers, de jeux et d&apos;un atelier d&apos;habitat en 3D.
              </li>
              <li>
                Le suivi de vos animaux : carnet de santé, soins à faire, rappels, agenda, relevés de l&apos;habitat et
                dépenses. Il s&apos;essaie sans compte avec un animal ; un compte le conserve et le rend accessible sur
                vos autres appareils.
              </li>
              <li>
                Des partages facultatifs : page publique d&apos;un animal, avis de recherche, lien pour la personne qui
                le garde, lien d&apos;agenda, export et reprise d&apos;un carnet.
              </li>
              <li>
                Un magasin pouvant présenter des liens vers des sites marchands partenaires (liens d&apos;affiliation,
                signalés comme tels).
              </li>
              <li>Un abonnement Premium et une communauté, à partir de leur ouverture (articles 13 et 14).</li>
            </UL>
          ),
        },
        {
          id: 'compte',
          title: '3. Compte et âge minimum',
          body: (
            <>
              <P>
                Vous devez avoir au moins {LEGAL.minimumAge} ans pour créer un compte. Vous vous engagez à fournir une
                adresse e-mail valide, à garder votre mot de passe confidentiel et à nous signaler toute utilisation
                non autorisée de votre compte.
              </P>
              <P>
                Vous pouvez supprimer votre compte à tout moment et gratuitement depuis{' '}
                {L(LEGAL_ROUTES.accountSettings, 'Compte > Profil et sécurité')}.
              </P>
            </>
          ),
        },
        {
          id: 'veterinaire',
          title: '4. Informations de santé : pas de substitution à un vétérinaire',
          body: (
            <P>
              Les informations fournies (soins, alimentation, santé, médicaments, dangers, habitat, jeux, rappels) sont
              générales et indicatives. Elles ne constituent ni un diagnostic, ni une prescription, ni un avis vétérinaire, et ne
              remplacent pas la consultation d&apos;un vétérinaire. En cas de doute, de symptôme ou d&apos;urgence,
              contactez sans délai un vétérinaire. Les rappels du service sont une aide : ils ne garantissent pas
              qu&apos;un soin sera réalisé à temps.
            </P>
          ),
        },
        {
          id: 'reglementation',
          title: '5. Réglementation sur la détention des animaux',
          body: (
            <P>
              Les informations réglementaires (statut CITES, protection, autorisations) sont fournies à titre
              indicatif et peuvent être incomplètes ou ne plus être à jour. Il vous appartient de vérifier la
              réglementation applicable avant d&apos;acquérir ou de détenir un animal, notamment en France
              l&apos;arrêté du 8 octobre 2018 relatif à la détention d&apos;animaux d&apos;espèces non domestiques,
              auprès des autorités compétentes (direction départementale de la protection des populations).
            </P>
          ),
        },
        {
          id: 'contenus',
          title: '6. Vos contenus',
          body: (
            <>
              <P>
                Vous restez propriétaire des contenus que vous ajoutez (photos, notes, informations sur vos animaux).
                Vous nous autorisez à les héberger et à les afficher uniquement pour vous fournir le service et, si
                vous activez le partage public, à les afficher aux personnes disposant du lien, pendant la durée du
                partage.
              </P>
              <P>
                Vous garantissez disposer des droits sur les photos que vous importez et vous vous interdisez de
                publier des contenus illicites, injurieux, portant atteinte aux droits de tiers ou contenant des
                données personnelles de tiers sans leur accord.
              </P>
            </>
          ),
        },
        {
          id: 'partage',
          title: '7. Partages',
          body: (
            <>
              <P>
              Le partage public d&apos;un animal est désactivé par défaut. Lorsque vous l&apos;activez, toute
              personne disposant du lien ou du QR code peut consulter les informations rendues publiques. Vous pouvez
              désactiver le partage à tout moment ; le lien cesse alors de fonctionner.
              </P>
              <P>
                Un avis de recherche rend publics le lieu, le message et le moyen de contact que vous saisissez,
                jusqu&apos;à ce que vous le retiriez. Un lien de garde donne accès, pendant les dates choisies, aux
                consignes, aux soins et aux numéros que vous y mettez : ne le remettez qu&apos;à la personne
                concernée. Vous pouvez l&apos;arrêter ou le remplacer à tout moment.
              </P>
            </>
          ),
        },
        {
          id: 'affiliation',
          title: '8. Liens d’affiliation et sites tiers',
          body: (
            <P>
              Si des liens partenaires vers des sites marchands sont proposés, ils sont signalés comme tels et
              peuvent rapporter une commission à {LEGAL.serviceName} ; le prix payé reste identique pour vous. Les achats sont conclus directement avec
              le marchand, selon ses propres conditions ; {LEGAL.serviceName} n&apos;est pas partie à cette vente.
              Voir la page {L(LEGAL_ROUTES.transparency, 'Transparence et affiliation')}.
            </P>
          ),
        },
        {
          id: 'sources',
          title: '9. Données issues de sources ouvertes',
          body: (
            <P>
              Une partie des contenus provient de bases ouvertes (voir{' '}
              {L(LEGAL_ROUTES.sources, 'Sources et licences')}). Malgré notre attention, ces données peuvent
              comporter des erreurs ou des lacunes ; signalez-nous toute inexactitude.
            </P>
          ),
        },
        {
          id: 'disponibilite',
          title: '10. Disponibilité',
          body: (
            <P>
              Nous nous efforçons d&apos;assurer l&apos;accès au service, sans garantie de disponibilité
              permanente. Le service peut être interrompu pour maintenance, mise à jour ou en cas de défaillance de
              nos prestataires. Nous vous recommandons d&apos;exporter régulièrement vos données.
            </P>
          ),
        },
        {
          id: 'responsabilite',
          title: '11. Responsabilité',
          body: (
            <P>
              {LEGAL.serviceName} ne saurait être tenu responsable des décisions prises sur la seule base des
              informations du service, ni des dommages résultant d&apos;une utilisation non conforme aux présentes
              CGU. Ces limites ne s&apos;appliquent pas lorsque la loi l&apos;interdit, notamment en cas de faute
              lourde ou de dommage corporel, et ne privent pas les consommateurs des droits que leur accorde la loi.
            </P>
          ),
        },
        {
          id: 'suspension',
          title: '12. Suspension et résiliation',
          body: (
            <P>
              En cas de manquement grave aux présentes CGU, nous pouvons suspendre ou supprimer un compte, après
              notification motivée sauf urgence (contenu illicite, atteinte à la sécurité). Vous pouvez mettre fin à
              votre utilisation à tout moment en supprimant votre compte.
            </P>
          ),
        },
        {
          id: 'payant',
          title: '13. Abonnement Premium',
          body: (
            <>
              <P>
                Le service est gratuit pour un animal, carnet de santé complet compris. L&apos;abonnement Premium est
                facultatif. À partir de sa mise en vente, il se souscrit uniquement dans l&apos;application mobile, par
                l&apos;achat intégré d&apos;Apple ou de Google : le site ne propose aucun paiement.
              </P>
              <P>
                Le prix, la durée, le renouvellement, les modalités de résiliation et votre droit de rétractation vous
                sont présentés avant tout paiement. L&apos;abonnement se gère et se résilie dans les réglages de votre
                compte Apple ou Google ; supprimer votre compte {LEGAL.serviceName} ne le résilie pas.
              </P>
              <P>
                À la fin de l&apos;abonnement, toutes vos données restent lisibles, exportables et supprimables. Seuls
                s&apos;arrêtent la page publique permanente, l&apos;ajout d&apos;un animal et la modification de ce qui
                relève de Premium.
              </P>
            </>
          ),
        },
        {
          id: 'communaute',
          title: '14. Communauté',
          body: (
            <>
              <P>
                À partir de son ouverture, la communauté est réservée aux comptes qui l&apos;activent, confirment avoir{' '}
                {LEGAL.minimumAge} ans et acceptent ses règles. Vos publications y sont visibles des autres membres sous
                votre pseudonyme. Vous nous autorisez à les héberger et à les afficher dans la communauté, sans autre
                usage, jusqu&apos;à ce que vous les supprimiez.
              </P>
              <P>
                Chaque membre peut signaler un contenu ou une personne et bloquer quelqu&apos;un. Un contenu signalé par
                plusieurs membres peut être masqué automatiquement en attendant qu&apos;une personne l&apos;examine.
                Un contenu contraire aux règles ou à la loi peut être retiré, et un compte suspendu de la communauté.
                Toute décision vous est notifiée avec ses motifs ; vous pouvez la contester gratuitement dans le service
                pendant six mois, puis saisir un organisme de règlement extrajudiciaire ou un juge.
              </P>
            </>
          ),
        },
        {
          id: 'modification',
          title: '15. Modification des CGU',
          body: (
            <P>
              Nous pouvons modifier les présentes CGU. En cas de modification substantielle, vous en serez informé
              dans le service ou par e-mail avant son entrée en vigueur ; si vous la refusez, vous pouvez supprimer
              votre compte.
            </P>
          ),
        },
        {
          id: 'droit',
          title: '16. Droit applicable et litiges',
          body: (
            <P>
              Les présentes CGU sont soumises au droit français. En cas de litige, nous vous invitons à nous
              contacter d&apos;abord à {contact} afin de rechercher une solution amiable. À défaut, le litige sera
              porté devant les juridictions compétentes ; si vous êtes consommateur, vous pouvez saisir notamment la
              juridiction du lieu de votre domicile.
            </P>
          ),
        },
      ],
    },

    sources: {
      title: 'Sources et licences',
      sections: [
        {
          id: 'principe',
          title: 'Principe',
          body: (
            <P>
              {LEGAL.serviceName} assemble des informations issues de bases de données ouvertes. Nous remercions
              leurs contributeurs. Chaque source conserve sa licence ; lorsque vous réutilisez ces contenus, vous
              devez respecter la licence d&apos;origine indiquée ci-dessous.
            </P>
          ),
        },
        {
          id: 'wikipedia',
          title: 'Wikipédia',
          body: (
            <P>
              Les extraits d&apos;articles de Wikipédia sont diffusés sous licence{' '}
              <A href="https://creativecommons.org/licenses/by-sa/4.0/deed.fr">
                Creative Commons Attribution – Partage dans les mêmes conditions 4.0 (CC BY-SA 4.0)
              </A>
              . Auteurs : les contributeurs de Wikipédia, dont l&apos;historique est consultable sur chaque article
              d&apos;origine. Les extraits peuvent être raccourcis ou mis en forme ; ces adaptations sont diffusées
              sous la même licence.
            </P>
          ),
        },
        {
          id: 'wikidata',
          title: 'Wikidata',
          body: (
            <P>
              Les données structurées de Wikidata sont placées dans le domaine public (
              <A href="https://creativecommons.org/publicdomain/zero/1.0/deed.fr">CC0 1.0</A>).
            </P>
          ),
        },
        {
          id: 'gbif',
          title: 'GBIF',
          body: (
            <>
              <P>
                Les données taxonomiques et d&apos;occurrence proviennent du Global Biodiversity Information Facility
                (<A href="https://www.gbif.org">www.gbif.org</A>). Citation : « GBIF.org (2026), GBIF Home Page.
                Disponible sur https://www.gbif.org ».
              </P>
              <P>
                Chaque jeu de données publié sur GBIF a sa propre licence (CC0 1.0, CC BY 4.0 ou CC BY-NC 4.0) et sa
                propre citation, indiquées sur sa page GBIF. Les statuts de conservation proviennent de la Liste
                rouge de l&apos;UICN (© UICN), soumise aux conditions d&apos;utilisation de l&apos;UICN.
              </P>
            </>
          ),
        },
        {
          id: 'opff',
          title: 'Open Pet Food Facts',
          body: (
            <P>
              Les informations sur les aliments proviennent d&apos;
              <A href="https://world.openpetfoodfacts.org">Open Pet Food Facts</A>. La base de données est
              disponible sous{' '}
              <A href="https://opendatacommons.org/licenses/odbl/1-0/">Open Database License (ODbL) 1.0</A>, son
              contenu individuel sous Database Contents License (DbCL) 1.0, et les photos de produits sous licence
              Creative Commons Attribution – Partage dans les mêmes conditions (CC BY-SA).
            </P>
          ),
        },
        {
          id: 'species-plus',
          title: 'Species+ / CITES',
          body: (
            <P>
              Les informations sur le statut CITES proviennent de{' '}
              <A href="https://speciesplus.net">Species+</A> : UNEP-WCMC, The Species+ Website, Nairobi (Kenya),
              compilé par UNEP-WCMC, Cambridge (Royaume-Uni). Elles sont indicatives : seuls les textes officiels
              de la CITES et de l&apos;Union européenne font foi.
            </P>
          ),
        },
        {
          id: 'pubmed',
          title: 'PubMed',
          body: (
            <P>
              Les références scientifiques (titres, auteurs, revues) proviennent de{' '}
              <A href="https://pubmed.ncbi.nlm.nih.gov">PubMed</A>, service de la National Library of Medicine
              (NLM) des États-Unis. La NLM ne cautionne pas {LEGAL.serviceName}. Les articles eux-mêmes restent
              soumis aux droits de leurs auteurs et éditeurs : nous n&apos;affichons que des références et des
              liens.
            </P>
          ),
        },
        {
          id: 'autres',
          title: 'Autres sources',
          body: (
            <UL>
              <li>
                <A href="https://www.inaturalist.org">iNaturalist</A> : observations et photos sous la licence
                choisie par chaque observateur (CC0, CC BY, CC BY-NC…), avec attribution à son auteur.
              </li>
              <li>
                <A href="https://eol.org">Encyclopedia of Life</A> : licence propre à chaque contenu, indiquée par
                EOL.
              </li>
              <li>
                <A href="https://animaldiversity.org">Animal Diversity Web</A> (University of Michigan) : lecture
                proposée après certaines questions du quiz. Aucun de ses textes n&apos;est repris.
              </li>
            </UL>
          ),
        },
        {
          id: 'photographies',
          title: 'Photographies',
          body: (
            <>
              <P>
                Les photographies d&apos;animaux et de nature du site proviennent de{' '}
                <A href="https://commons.wikimedia.org">Wikimedia Commons</A>. Leur licence a été vérifiée sur la
                page de chaque fichier ; aucune n&apos;est générée par une intelligence artificielle. Chaque photo
                est créditée là où elle s&apos;affiche ; les adaptations des photos sous licence CC BY-SA sont
                diffusées sous la même licence.
              </P>
              <PhotoCreditsTable lang="fr" />
              <P>
                Les photographies du quiz des animaux viennent de Wikimedia Commons et d&apos;iNaturalist ; elles ont été
                réduites et converties au format WebP. L&apos;auteur et la licence s&apos;affichent sous chaque photo, et la liste
                complète se trouve sur la page {L(LEGAL_ROUTES.quizPhotos, 'Photos du quiz')}.
              </P>
            </>
          ),
        },
        {
          id: 'logiciels',
          title: 'Polices, icônes et textures',
          body: (
            <UL>
              <li>Polices Fraunces, IBM Plex Sans et IBM Plex Mono : SIL Open Font License 1.1.</li>
              <li>Icônes Lucide : licence ISC.</li>
              <li>
                Textures de sol de l&apos;atelier d&apos;habitat :{' '}
                <A href="https://ambientcg.com">ambientCG</A>, CC0 1.0 (domaine public), réduites et converties au
                format WebP.
              </li>
            </UL>
          ),
        },
        {
          id: 'signaler',
          title: 'Signaler un problème',
          body: (
            <P>
              Si vous constatez une attribution manquante ou incorrecte, écrivez-nous à {contact} : nous la
              corrigerons rapidement.
            </P>
          ),
        },
      ],
    },
  };
}

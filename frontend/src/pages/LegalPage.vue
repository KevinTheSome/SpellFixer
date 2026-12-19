<script setup lang="ts">
const { page } = defineProps<{ page: 'privacy' | 'terms' }>()
const privacy = page === 'privacy'
const title = privacy ? 'Privacy Policy' : 'Terms of Use'
const operator = import.meta.env.VITE_LEGAL_OPERATOR?.trim()
const email = import.meta.env.VITE_PRIVACY_EMAIL?.trim()
const hosting = import.meta.env.VITE_PRIVACY_HOSTING_EN?.trim()

document.title = `${title} · SpellFixer`

// The notice can be linked directly from forms, before the page bundle has loaded.
if (location.hash === '#collection') {
  requestAnimationFrame(() => document.getElementById('collection')?.scrollIntoView())
}
</script>

<template>
  <main class="legal">
    <a class="legal-back" href="/">← Back to SpellFixer</a>
    <h1>{{ title }}</h1>
    <p>Last updated: December 19, 2026.</p>
    <p>
      Service operator and data controller:
      <strong>{{ operator || 'not configured for this deployment' }}</strong>.
      <template v-if="email">
        Private contact: <a :href="`mailto:${email}`">{{ email }}</a>.
      </template>
      <template v-else>
        This deployment has not published a private contact yet.
      </template>
    </p>

    <template v-if="privacy">
      <section aria-labelledby="collection">
        <h2 id="collection">Notice at Collection</h2>
        <p>We do not sell personal information or share it for cross-context behavioral advertising. The categories below come from you, your browser, or your use of SpellFixer.</p>
        <ul>
          <li><strong>Identifiers and account credentials:</strong> To create and secure an optional account, the server receives your username and password and stores a password hash, account ID, creation date and session tokens. The live account keeps these until deletion; individual sessions are revoked when you sign out or delete account data. You can practise without providing credentials.</li>
          <li><strong>Practice activity and text you enter:</strong> Guest answers, saved words, test results and progress are stored in your browser. If you have an account, the service stores synced answers, saved words, test results, scores and dates/times to track progress and schedule reviews. Guest history is uploaded only if you choose to import it when registering. Synced records stay until you clear them or delete the account.</li>
          <li><strong>Request information:</strong> Hosting systems process IP addresses, browser details and request URLs to deliver and secure the service. When requesting spelling suggestions, the server also receives the requested word and language. This lookup does not create a practice record by itself. A speech-model download requests language assets; sanoTTS generates pronunciation on your device without sending the spoken word to SpellFixer’s server. See hosting and retention below.</li>
          <li><strong>Abuse-prevention data:</strong> SpellFixer uses your IP address and, for some signed-in requests, your internal account ID to limit how often features can be called. The app keeps request counters and timing by feature in server memory. Idle counters are removed once their limits have recovered, within about 30 minutes, and all counters clear when the server restarts. The limiter does not store passwords, sign-in tokens or practice content. Separate hosting and security logs follow the operator’s retention policy below.</li>
          <li><strong>Optional leaderboard:</strong> If you join, anyone can see your username and XP, including scores from past practice. Your choice is recorded until you leave, delete account data or delete the account. Leaving takes you off the live board; it cannot erase copies other people saved.</li>
          <li><strong>Optional reminders:</strong> If enabled, the server uses your time zone, reminder time, push address and subscription keys, and records the last delivery day. Settings are kept until you turn reminders off, delete account data or delete the account. Invalid subscriptions are removed when the push service reports that they have expired.</li>
          <li><strong>Privacy correspondence:</strong> If you write to us, we use your email address and message to handle the request and keep a record as needed to document our response or meet legal obligations.</li>
        </ul>
        <p><a href="#rights">Privacy rights and requests</a> · <a href="#storage">Browser storage and tracking</a></p>
      </section>
      <section>
        <h2>Why we process this information under the GDPR</h2>
        <p>We process account and practice information to provide the service you request (contract), and technical request information to keep it working securely (legitimate interests in reliability and abuse prevention). We rely on your consent to publish leaderboard entries and deliver optional reminders. You can withdraw that consent in Settings; withdrawal does not affect prior lawful processing. We may also process information to meet legal obligations. Practice recommendations and scoring do not make decisions with legal or similarly significant effects.</p>
      </section>
      <section>
        <h2>Service providers, hosting and retention</h2>
        <p>Our hosting and database providers receive the information needed to run the site and store account data. If the deployment uses a traffic protection provider, it processes technical request information to identify and limit abusive traffic. When reminders are enabled, Google’s push service handles notification delivery. GitHub’s scheduled job triggers the reminder check without receiving individual subscription or practice records. GitHub’s own privacy terms apply when you follow the repository link.</p>
        <p>{{ hosting || 'The reference deployment uses Render for web hosting and Neon for the database. Hosting regions, log and backup retention, and any safeguards for international transfers must be provided by the operator of this deployment.' }}</p>
        <p>Deletion removes the relevant data from the live service. Backup copies, if retained, are subject to the deployment’s backup retention period. Copies in other browsers must be cleared on those devices.</p>
      </section>
      <section aria-labelledby="storage">
        <h2 id="storage">Browser storage and tracking</h2>
        <p>SpellFixer uses first-party browser storage for sign-in sessions, preferences, downloaded lesson content and local progress. It does not set advertising or analytics cookies, include cross-site trackers, or let third parties track your activity across sites through the app. Do Not Track and Global Privacy Control do not change app behavior because it does not track you across sites or sell or share data for cross-context advertising.</p>
        <p>To remove local copies, sign out and clear this site’s data in your browser. This removes guest progress, preferences and offline copies from that browser without deleting synced data from the server. Individual speech downloads can also be removed in Settings. You can revoke notification permission in your browser. When built-in device speech is used, your browser or operating system may send the word to its own voice provider.</p>
      </section>
      <section aria-labelledby="rights">
        <h2 id="rights">Your privacy rights</h2>
        <p>Use Settings to delete your synced data or account, leave the public leaderboard, or turn off reminders. For other requests, use the private contact above. Describe what you want and provide your username if relevant. Do not send your password, session token or practice answers. We may ask you to verify control of the account before acting. An authorized agent can submit a request through the same contact with proof of authority; we may also verify your identity directly.</p>
        <p>Where the GDPR applies, you can request access, correction, erasure, restriction or portability, object to processing based on legitimate interests, and complain to your local data protection authority. You may withdraw optional consent at any time.</p>
        <p>Where California’s CCPA applies, you can request the categories and specific pieces of information collected, sources, purposes and disclosures, and ask for correction or deletion, subject to exceptions. You have the right not to be discriminated against for making a request. We do not sell or share personal information for cross-context behavioral advertising. We use sensitive account credentials only to provide and secure your account. The categories, uses and recipients shown above describe this release; contact the operator for prior-period disclosures.</p>
        <p>The service is not intended for children under 13. If you believe a child has provided personal information, contact the operator privately so it can be reviewed and removed where appropriate.</p>
        <p>We will update the date above when this policy changes and provide additional notice before material changes to data use take effect.</p>
      </section>
    </template>

    <template v-else>
      <section>
        <h2>Using the service</h2>
        <p>SpellFixer provides practice exercises. Corrections and scores may contain errors and are not a certification. The service is not intended for children under 13. If you are a minor and need permission under applicable law, obtain it from your parent or guardian before creating an account.</p>
        <h2>Your account and content</h2>
        <p>Protect your sign-in details and choose a nickname if you plan to use the public leaderboard. Only submit material you have the right to use; avoid including personal or confidential information in saved words or answers. You keep your rights to your content and allow the service to process it to provide the features you choose. Do not access other people’s accounts or disrupt the service.</p>
        <h2>Availability and licensing</h2>
        <p>We may temporarily limit requests to keep SpellFixer available. This can affect sign-in, suggestions and account sync, including when several people share an internet connection. If a request is limited, wait and try again. Do not circumvent these limits or use automation that disrupts the service.</p>
        <p>The service may change or become unavailable. These terms do not limit your statutory rights or change the <a href="/licenses.txt">project’s source license</a>. See the <a href="/?legal=privacy">Privacy Policy</a> for your data choices.</p>
      </section>
    </template>
  </main>
</template>

<style scoped>
.legal { width:min(100%, 74ch); box-sizing:border-box; margin:0 auto; padding:24px clamp(16px,5vw,36px) 48px; text-align:start; color:var(--text-h); overflow-wrap:anywhere; }
.legal-back { display:inline-flex; align-items:center; min-height:44px; }
a { color:inherit; text-underline-offset:3px; }
a:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
p + p, li + li { margin-top:12px; }
section, section h2:not(:first-child) { margin-top:28px; }
</style>

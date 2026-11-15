import type { ReactNode } from "react";

/** Contact pour les demandes liées aux données personnelles. */
const CONTACT_EMAIL = "contact@soratix.fr";
const LAST_UPDATE = "15 novembre 2026";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold text-zinc-100">{title}</h2>
      {children}
    </section>
  );
}

export function PrivacyPage() {
  return (
    <article className="mx-auto flex max-w-2xl flex-col gap-6 text-sm leading-relaxed text-zinc-300">
      <header>
        <h1 className="text-2xl font-bold text-zinc-100">Confidentialité</h1>
        <p className="text-zinc-500">Dernière mise à jour : {LAST_UPDATE}</p>
      </header>

      <p>
        NakamaGames est un site de mini-jeux entre amis, sans publicité ni but commercial. Il
        collecte le strict minimum pour fonctionner.
      </p>

      <Section title="Données enregistrées">
        <p>Quand tu te connectes avec Discord, nous enregistrons uniquement :</p>
        <ul className="list-disc pl-5">
          <li>ton identifiant Discord ;</li>
          <li>ton nom d'utilisateur et ton pseudo affiché ;</li>
          <li>la référence de ton avatar ;</li>
          <li>les dates de création du compte et de dernière connexion.</li>
        </ul>
        <p>
          Nous ne demandons à Discord que l'autorisation « identify » : nous n'avons accès ni à ton
          adresse email, ni à tes serveurs, ni à tes messages, ni à ta liste d'amis Discord. Le
          jeton fourni par Discord est révoqué immédiatement après la lecture de ton profil : il
          n'est pas conservé.
        </p>
      </Section>

      <Section title="Cookies">
        <p>
          Un seul cookie, strictement nécessaire : il maintient ta session ouverte (30 jours,
          prolongée quand tu reviens). Un cookie temporaire protège aussi la connexion avec Discord
          (10 minutes). Aucun cookie de mesure d'audience ni de publicité : aucun consentement n'est
          donc requis.
        </p>
      </Section>

      <Section title="Pourquoi">
        <p>
          Uniquement pour t'identifier, afficher ton pseudo et ton avatar aux autres joueurs, et
          faire fonctionner les salons et les parties. Tes données ne sont ni vendues, ni partagées,
          ni utilisées à d'autres fins.
        </p>
      </Section>

      <Section title="Où et combien de temps">
        <p>
          Les données sont hébergées sur un serveur situé en France (Paris). Elles sont conservées
          tant que ton compte existe ; les sessions expirées sont effacées automatiquement. Les
          sauvegardes de la base sont chiffrées.
        </p>
      </Section>

      <Section title="Tes droits">
        <p>
          Tu peux supprimer ton compte et toutes tes données à tout moment depuis la page « Mon
          compte ». Pour toute autre demande (accès, rectification, question) :{" "}
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="text-violet-400 underline hover:text-violet-300"
          >
            {CONTACT_EMAIL}
          </a>
          . Tu peux aussi saisir la{" "}
          <a
            href="https://www.cnil.fr"
            target="_blank"
            rel="noreferrer"
            className="underline hover:text-zinc-100"
          >
            CNIL
          </a>
          .
        </p>
      </Section>
    </article>
  );
}

import { Link } from "react-router";

export function NotFoundPage() {
  return (
    <div className="flex flex-col items-center gap-4 py-16 text-center">
      <h1 className="text-2xl font-bold">Page introuvable</h1>
      <p className="text-zinc-400">Cette page n'existe pas (ou plus).</p>
      <Link to="/" className="text-violet-400 underline hover:text-violet-300">
        Retour à l'accueil
      </Link>
    </div>
  );
}

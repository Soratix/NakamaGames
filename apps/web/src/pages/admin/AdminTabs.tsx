import type { ReactNode } from "react";
import { NavLink } from "react-router";
import { useAuth } from "../../auth/useAuth";
import { NotFoundPage } from "../NotFoundPage";

const TABS = [
  { to: "/admin/questions", label: "Questions" },
  { to: "/admin/fiches", label: "Fiches" },
  { to: "/admin/tri", label: "Tri" },
  { to: "/admin/estimation", label: "Estimation" },
  { to: "/admin/categories", label: "Catégories" },
  { to: "/admin/tags", label: "Tags" },
  { to: "/admin/undercover", label: "Undercover" },
  { to: "/admin/bluff", label: "Bluff" },
];

/** Onglets de l'administration (quiz, Undercover, Bluff). */
export function AdminTabs() {
  return (
    <nav className="flex gap-1 border-b border-zinc-800" aria-label="Administration">
      {TABS.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          className={({ isActive }) =>
            `-mb-px border-b-2 px-4 py-2 text-sm font-medium transition ${
              isActive
                ? "border-violet-500 text-white"
                : "border-transparent text-zinc-400 hover:text-zinc-200"
            }`
          }
        >
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}

/** Réservé aux admins : sinon, page introuvable (l'API refuse de toute façon). */
export function AdminOnly({ children }: { children: ReactNode }) {
  const { user, isAdmin } = useAuth();
  if (user === undefined) return null;
  if (!isAdmin) return <NotFoundPage />;
  return (
    <div className="flex flex-col gap-5">
      <AdminTabs />
      {children}
    </div>
  );
}

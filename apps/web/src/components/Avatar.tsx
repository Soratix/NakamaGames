const COLORS = ["bg-violet-600", "bg-sky-600", "bg-emerald-600", "bg-amber-600", "bg-rose-600"];

/** Avatar Discord, ou pastille colorée avec l'initiale (invités). */
export function Avatar({
  name,
  url,
  size = "size-10",
}: {
  name: string;
  url: string | null;
  size?: string;
}) {
  if (url) return <img src={url} alt="" className={`${size} shrink-0 rounded-full`} />;
  const color = COLORS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
  return (
    <span
      aria-hidden
      className={`${size} ${color} flex shrink-0 items-center justify-center rounded-full font-bold text-white`}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

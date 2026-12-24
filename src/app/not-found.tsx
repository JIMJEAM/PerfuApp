import Link from "next/link";

export default function NotFound() {
  return (
    <div className="wrap section narrow">
      <h1>Esta página no existe</h1>
      <p>Puede que el perfume haya cambiado de nombre. <Link href="/perfumes">Búscalo en el catálogo</Link>.</p>
    </div>
  );
}

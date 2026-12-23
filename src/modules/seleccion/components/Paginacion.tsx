import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { formatoNumero } from "../fase1/config";

const n = (x: number) => formatoNumero.format(x);
type Props = { pagina: number; paginas: number; cuenta: number; tam: number; ir: (pagina: number) => string };
export default function Paginacion({ pagina, paginas, cuenta, tam, ir }: Props) {
  if (!cuenta) return null;
  return (
    <nav className="tb-pie" aria-label="Páginas">
      <span>{n((pagina - 1) * tam + 1)} a {n(Math.min(cuenta, pagina * tam))} de {n(cuenta)}</span>
      <span className="tb-paginas"><span>Página {n(pagina)} de {n(paginas)}</span>
        {pagina > 1 ? <Link className="btn-ico" href={ir(pagina - 1)} aria-label="Página anterior" title="Página anterior"><ChevronLeft /></Link> : <span className="btn-ico" aria-hidden="true"><ChevronLeft /></span>}
        {pagina < paginas ? <Link className="btn-ico" href={ir(pagina + 1)} aria-label="Página siguiente" title="Página siguiente"><ChevronRight /></Link> : <span className="btn-ico" aria-hidden="true"><ChevronRight /></span>}</span>
    </nav>
  );
}

// Fuente del banner y de los íconos de los correos. Uso: npm run correo:banner
// Genera en public/correo/ (PNG a 2x, se muestran a la mitad):
//   banner-2027.png   1360 × 520  (se muestra a 680 × 260)
//   red-instagram.png, red-youtube.png, red-linkedin.png   56 × 56 (se muestran a 28 × 28)
//
// Los logos son archivos aparte: al recibir los definitivos, reemplázalos y vuelve a correr el script.
//   public/correo/logo-jc.png    Jóvenes creaTIvos. Hoy: Aplicación 1 (círculo). El manual recomienda la
//                                Aplicación 2 (horizontal) para piezas digitales: reemplazar cuando llegue.
//   public/correo/logo-rofe.png  Fundación ROFÉ (opcional). Si no existe, el banner sale sin él.
// Cada logo se ajusta dentro de su caja sin deformarse (sirve igual para el logo redondo o el horizontal), con un
// margen libre alrededor (área de protección) y avisando si queda por debajo del tamaño mínimo del manual.
//
// Colores del manual de marca (DE-004-M v02, 5.7): azul #0C175D, naranja #F7972B, durazno #F6C486.
import { existsSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const DIR = join(process.cwd(), "public", "correo");
const AZUL = "#0C175D";
const NARANJA = "#F7972B";
const DURAZNO = "#F6C486";

const ANCHO = 1360;
const ALTO = 520;
/** Área de protección alrededor de cada logo (px a 2x): nada se dibuja dentro. */
const PROTECCION = 40;
/** Tamaño mínimo del manual (5.4 y 5.5) convertido a px a 96 ppp: Aplicación 1 = 2,72 cm; Aplicación 2 = 4,18 cm. */
const MINIMO_PX = { redondo: 103, horizontal: 158 };
/** El banner se ve a 680 px en escritorio y a ~375 px en el celular. */
const ESCALA_CELULAR = 375 / ANCHO;

type Caja = { x: number; y: number; w: number; h: number };

/** Ajusta el logo dentro de la caja (menos el área de protección), centrado en vertical y alineado a la izquierda. */
async function colocarLogo(archivo: string, caja: Caja, nombre: string) {
  const interior = { w: caja.w - PROTECCION * 2, h: caja.h - PROTECCION * 2 };
  const img = sharp(archivo).resize({ width: interior.w, height: interior.h, fit: "inside" });
  const { data, info } = await img.png().toBuffer({ resolveWithObject: true });
  const horizontal = info.width / info.height > 1.6;
  const anchoCelular = Math.round(info.width * ESCALA_CELULAR);
  const minimo = horizontal ? MINIMO_PX.horizontal : MINIMO_PX.redondo;
  if (anchoCelular < minimo) console.warn(`Aviso: ${nombre} queda en ${anchoCelular} px en el celular (mínimo del manual ≈ ${minimo} px).`);
  return { input: data, left: caja.x + PROTECCION, top: Math.round(caja.y + (caja.h - info.height) / 2), ancho: info.width };
}

/** Bloques geométricos al estilo de la clausura y de la landing 2027 (sin texto: el banner es decorativo). */
function fondoSvg(x2027: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${ALTO}" viewBox="0 0 ${ANCHO} ${ALTO}">
  <rect width="${ANCHO}" height="${ALTO}" fill="#FFFFFF"/>
  <g>
    <path d="M1040 0 H1360 V200 A200 200 0 0 1 1160 0 Z" fill="${AZUL}"/>
    <rect x="980" y="150" width="220" height="220" rx="36" fill="${NARANJA}"/>
    <circle cx="1270" cy="330" r="90" fill="${DURAZNO}"/>
    <path d="M1200 520 A160 160 0 0 1 1360 360 V520 Z" fill="${NARANJA}"/>
    <rect x="1080" y="400" width="120" height="120" rx="24" fill="${AZUL}"/>
    <circle cx="930" cy="440" r="34" fill="${DURAZNO}"/>
  </g>
  <text x="${x2027}" y="318" font-family="'Century Gothic', Arial, Helvetica, sans-serif" font-size="124" font-weight="700" fill="${AZUL}" letter-spacing="4">2027</text>
</svg>`;
}

async function banner() {
  const jc = join(DIR, "logo-jc.png");
  const rofe = join(DIR, "logo-rofe.png");
  if (!existsSync(jc)) throw new Error("Falta public/correo/logo-jc.png");
  const conRofe = existsSync(rofe);
  // Con el logo de ROFÉ arriba, el de Jóvenes creaTIvos baja y se achica un poco.
  const capas = [];
  if (conRofe) capas.push(await colocarLogo(rofe, { x: 40, y: 0, w: 320, h: 150 }, "logo de ROFÉ"));
  const logoJc = await colocarLogo(jc, conRofe ? { x: 40, y: 130, w: 560, h: 390 } : { x: 40, y: 20, w: 600, h: 480 }, "logo de Jóvenes creaTIvos");
  capas.push(logoJc);
  const x2027 = logoJc.left + logoJc.ancho + PROTECCION;
  await sharp(Buffer.from(fondoSvg(x2027)))
    .composite(capas.map(({ input, left, top }) => ({ input, left, top })))
    .png({ compressionLevel: 9, palette: true, quality: 90 })
    .toFile(join(DIR, "banner-2027.png"));
}

/** Íconos de redes: glifo blanco sobre círculo azul (se ven igual en modo claro y oscuro). */
const GLIFOS: Record<string, string> = {
  instagram: `<rect x="16" y="16" width="24" height="24" rx="7" fill="none" stroke="#fff" stroke-width="3.2"/><circle cx="28" cy="28" r="5.6" fill="none" stroke="#fff" stroke-width="3.2"/><circle cx="35" cy="21" r="1.9" fill="#fff"/>`,
  youtube: `<rect x="13" y="18" width="30" height="20" rx="6" fill="#fff"/><path d="M25 23 L33 28 L25 33 Z" fill="${AZUL}"/>`,
  linkedin: `<rect x="16" y="23" width="5" height="16" fill="#fff"/><circle cx="18.5" cy="17.5" r="3" fill="#fff"/><path d="M25 23 H30 V25.5 C31 23.8 33 22.6 35.5 22.6 C39.5 22.6 41 25.2 41 29.5 V39 H36 V30.5 C36 28.4 35.3 27 33.4 27 C31.4 27 30 28.4 30 30.8 V39 H25 Z" fill="#fff"/>`,
};

async function iconos() {
  for (const [nombre, glifo] of Object.entries(GLIFOS)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="0 0 56 56"><circle cx="28" cy="28" r="28" fill="${AZUL}"/>${glifo}</svg>`;
    await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(join(DIR, `red-${nombre}.png`));
  }
}

async function main() {
  await banner();
  await iconos();
  console.log(`Listo: ${join(DIR, "banner-2027.png")} y los íconos de redes.`);
}

main().catch((e: unknown) => {
  console.error("No se pudo generar el banner:", e instanceof Error ? e.message : e);
  process.exitCode = 1;
});

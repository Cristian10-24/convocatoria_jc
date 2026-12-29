"use client";
// Campo del código. El de la app son 6 cifras: el celular muestra el teclado numérico y sugiere el código.
type Props = { id: string; etiqueta: string; valor: string; cambiar: (v: string) => void; error?: string; recuperacion?: boolean; foco?: boolean };

export default function CampoCodigo({ id, etiqueta, valor, cambiar, error, recuperacion, foco }: Props) {
  return (
    <div className="campo">
      <label className="lbl" htmlFor={id}>{etiqueta}</label>
      <input id={id} name={id} className={error ? "input sp-codigo is-error" : "input sp-codigo"} value={valor} autoFocus={foco}
        inputMode={recuperacion ? "text" : "numeric"} autoComplete={recuperacion ? "off" : "one-time-code"} autoCapitalize="characters" spellCheck={false}
        maxLength={recuperacion ? 20 : 7} placeholder={recuperacion ? "XXXX-XXXX-XXXX" : "000000"}
        onChange={(e) => cambiar(recuperacion ? e.target.value.toUpperCase() : e.target.value.replace(/[^\d ]/g, ""))}
        aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} />
      {error ? <span id={`${id}-error`} className="err" role="alert">{error}</span> : null}
    </div>
  );
}

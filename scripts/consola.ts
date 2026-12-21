// Preguntas por consola para los scripts. Con `oculta`, lo que se escribe no se muestra (contraseñas).
import { createInterface } from "node:readline";
import { stdin, stdout } from "node:process";

export function preguntar(texto: string, oculta = false): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: stdin, output: stdout, terminal: true });
    if (oculta) {
      // Muestra el texto de la pregunta pero no lo que se escribe.
      const rlInterna = rl as unknown as { _writeToOutput: (s: string) => void };
      let preguntaMostrada = false;
      rlInterna._writeToOutput = (s: string) => {
        if (!preguntaMostrada) {
          stdout.write(s);
          preguntaMostrada = true;
        }
      };
    }
    rl.question(texto, (respuesta) => {
      if (oculta) stdout.write("\n");
      rl.close();
      resolve(respuesta);
    });
  });
}

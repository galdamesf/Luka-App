import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { InicioDeUnMes } from "@/componentes/InicioDeUnMes";
import { ESTADO_INICIAL } from "@/dominio/formulario";
import type { Calendario } from "@/lib/periodo";

/* La ventana para mover un solo mes: que mes propone segun el dia, y entre que fechas deja elegir. */

function dibujar(hoy: string, calendario: Calendario = { diaInicio: 27, inicios: [] }): string {
  return renderToStaticMarkup(
    createElement(InicioDeUnMes, { calendario, hoy, accion: async () => ESTADO_INICIAL, alGuardar: () => undefined }),
  );
}

/** Solo lo que se lee, sin etiquetas. */
const texto = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");

describe("mover el inicio de un solo mes", () => {
  test("en Navidad, con el sueldo del 27 por llegar, propone enero", () => {
    const html = dibujar("2026-12-25");
    expect(html).toMatch(/<option value="2027-01" selected="">/);
    expect(html).toContain('min="2026-12-17"');
    expect(html).toContain('max="2027-01-06"');
    expect(html).toContain('value="2026-12-27"');
    expect(texto(html)).toContain("Enero va del 27 dic al 26 ene, y diciembre termina el 26 dic.");
    expect(html).not.toContain("Volver al");
  });

  test("lejos del proximo pago, propone el mes en que estas", () => {
    expect(dibujar("2026-12-05")).toMatch(/<option value="2026-12" selected="">/);
  });

  test("con el mes ya movido, muestra su fecha y como volver a la de siempre", () => {
    const html = dibujar("2026-12-25", { diaInicio: 27, inicios: [{ mes: "2027-01", desde: "2026-12-24" }] });
    expect(html).toMatch(/<option value="2027-01" selected="">/);
    expect(html).toContain('value="2026-12-24"');
    expect(texto(html)).toContain("Enero va del 24 dic al 26 ene, y diciembre termina el 23 dic.");
    expect(texto(html)).toContain("Volver al 27 dic");
  });
});

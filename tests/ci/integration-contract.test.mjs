import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const template = readFileSync(new URL("../../.github/PULL_REQUEST_TEMPLATE.md", import.meta.url), "utf8");

test("integration template retains preflight and class-specific rollback", () => {
  for (const field of ["Preflight:", "base/head", "checks aplicáveis", "Rollback/readback:", "Esforço prospectivo"])
    assert.ok(template.includes(field), field);
  const classes = ["CSS/tokens", "Header/HTML", "Controlador JS", "Catálogo pt-BR", "Projeção pública",
    "Preços públicos", "Auth", "Schema/persistência", "Assets", "CI", "Docs", "Branch hygiene"];
  for (const name of classes)
    assert.ok(template.split(/\r?\n/).some(line => line.startsWith("| " + name + " |") && line.length > name.length + 10), name);
  for (const risk of ["exposição anterior", "dados já gravados", "objetos antes de excluir", "efeitos externos"])
    assert.ok(template.includes(risk), risk);
});


test("integration template separates exact-head preflight, destination readback and publication", () => {
  for (const field of ["Base e origem:", "Alterações e não objetivos:", "Testes:", "Decisão de integração:",
    "GO / HOLD", "Readback após merge:", "SHA no destino", "ambiente, versão"])
    assert.ok(template.includes(field), field);
});

test("integration template names the completion criterion and consumer", () => {
  const field = template.split(/\r?\n/).find(line => line.startsWith("- Crit\u00e9rio de conclus\u00e3o (DoD):"));
  assert.ok(field?.includes("consumidor") && field.includes("resultado verific\u00e1vel"));
});

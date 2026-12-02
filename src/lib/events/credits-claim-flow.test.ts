import assert from "node:assert/strict";
import test from "node:test";
import { t } from "../i18n/dictionary.ts";
import {
  backClearsLinks,
  claimNavReducer,
  creditLinkKind,
  initialClaimNav,
  type ClaimNav,
  type ClaimNavAction,
} from "./credits-claim-flow.ts";

function act(state: ClaimNav, type: ClaimNavAction["type"]): ClaimNav {
  return claimNavReducer(state, { type });
}

test("cada camino usa el link que corresponde", () => {
  assert.equal(creditLinkKind("new"), "new");
  assert.equal(creditLinkKind("free-unsure"), "new");
  assert.equal(creditLinkKind("free-before"), "new");
  assert.equal(creditLinkKind("paid"), "existing");
});

test("la cuenta gratis abre la pregunta de fecha sin soltar el código", () => {
  const unlocked = act(initialClaimNav, "unlocked");
  assert.deepEqual(unlocked, { step: 3, choiceScreen: "main", path: null });

  const asking = act(unlocked, "choose-free");
  assert.equal(asking.step, 3);
  assert.equal(asking.choiceScreen, "free-date");
  assert.equal(backClearsLinks(asking), false);

  const backToOptions = act(asking, "back");
  assert.deepEqual(backToOptions, unlocked);
  assert.equal(backClearsLinks(unlocked), true);
});

test("no / no estoy seguro va al link nuevo y volver regresa a la pregunta", () => {
  const asking = act(act(initialClaimNav, "unlocked"), "choose-free");
  const unsure = act(asking, "free-no");
  assert.deepEqual(unsure, {
    step: 4,
    choiceScreen: "free-date",
    path: "free-unsure",
  });
  assert.equal(creditLinkKind(unsure.path!), "new");
  assert.equal(backClearsLinks(unsure), false);
  assert.deepEqual(act(unsure, "back"), asking);
});

test("cuenta de antes del 12 de oct va al link nuevo y volver regresa a la pregunta", () => {
  const asking = act(act(initialClaimNav, "unlocked"), "choose-free");
  const before = act(asking, "free-yes");
  assert.equal(before.path, "free-before");
  assert.equal(creditLinkKind("free-before"), "new");
  assert.deepEqual(act(before, "back"), asking);
});

test("sin cuenta y plan pago saltan al paso 4 y volver regresa a las 3 opciones", () => {
  const options = act(initialClaimNav, "unlocked");

  const created = act(options, "choose-new");
  assert.deepEqual(created, { step: 4, choiceScreen: "main", path: "new" });
  assert.deepEqual(act(created, "back"), options);

  const paid = act(options, "choose-paid");
  assert.deepEqual(paid, { step: 4, choiceScreen: "main", path: "paid" });
  assert.equal(creditLinkKind("paid"), "existing");
  assert.deepEqual(act(paid, "back"), options);
});

test("desde un plan pago se puede pasar al link de cuenta nueva", () => {
  const paid = act(act(initialClaimNav, "unlocked"), "choose-paid");
  const switched = act(paid, "switch-to-new");
  assert.equal(switched.path, "new");
  assert.equal(creditLinkKind("new"), "new");
  assert.deepEqual(act(switched, "back"), act(initialClaimNav, "unlocked"));
  assert.equal(act(switched, "switch-to-new"), switched);
});

test("volver al código o al correo suelta los links", () => {
  const options = act(initialClaimNav, "unlocked");
  assert.equal(backClearsLinks(options), true);
  const code = act(options, "back");
  assert.equal(code.step, 2);
  assert.equal(backClearsLinks(code), true);
  assert.equal(act(code, "back").step, 1);
  assert.equal(act(initialClaimNav, "back"), initialClaimNav);
});

test("las acciones de una pantalla no se cuelan en otra", () => {
  const options = act(initialClaimNav, "unlocked");
  assert.equal(act(options, "free-no"), options);
  assert.equal(act(options, "free-yes"), options);
  assert.equal(act(options, "switch-to-new"), options);

  const asking = act(options, "choose-free");
  assert.equal(act(asking, "choose-new"), asking);
  assert.equal(act(asking, "choose-paid"), asking);
});

test("la primera pantalla no menciona la fecha, unificar ni URLs", () => {
  const firstScreen = [
    t.chooseAccountType,
    t.accountNewTitle,
    t.accountNewDesc,
    t.accountFreeTitle,
    t.accountFreeDesc,
    t.accountPaidTitle,
    t.accountPaidDesc,
  ].join("\n");

  assert.equal(t.chooseAccountType, "¿Cómo estás con Grok Bot / Cursor hoy?");
  assert.equal(t.accountNewTitle, "No tengo cuenta");
  assert.equal(t.accountNewDesc, "Voy a crearla hoy.");
  assert.equal(t.accountFreeTitle, "Tengo cuenta gratis");
  assert.equal(t.accountFreeDesc, "Ya uso la versión gratis.");
  assert.equal(t.accountPaidTitle, "Ya pago un plan");
  assert.equal(t.accountPaidDesc, "Tengo suscripción activa.");
  assert.doesNotMatch(firstScreen, /12 de oct/i);
  assert.doesNotMatch(firstScreen, /unific/i);
  assert.doesNotMatch(firstScreen, /grok\.com|cursor\.com|https?:/i);
  assert.doesNotMatch(firstScreen, /SpaceXAI|oficial/i);
  assert.equal(/\bSpaceX\b/.test(firstScreen.replaceAll("SpaceXSI", "")), false);
});

test("la pregunta de fecha y el paso 4 dicen solo lo que hay que hacer", () => {
  assert.equal(t.freeDateTitle, "¿Creaste tu cuenta antes del 12 de octubre?");
  assert.equal(t.freeDateNoTitle, "No / No estoy seguro");
  assert.equal(t.freeDateYesTitle, "Sí, antes del 12 de oct");
  assert.equal(t.unifyHostLabel, "cursor.com/unify");
  assert.equal(
    `${t.unifyIfAsked} ${t.unifyHostLabel}.`,
    "Si al entrar te pide unificar tu cuenta, hacelo gratis en cursor.com/unify.",
  );
  assert.equal(`${t.unifyStepLead} ${t.unifyHostLabel}.`, "Unificá gratis en cursor.com/unify.");
  assert.equal(t.claimFreeMonthStep, "Reclamá tu mes gratis");
  assert.match(t.newUserValue, /1 mes gratis/);
  assert.match(t.existingUserValue, /\$30 USD en créditos de uso/);
  assert.equal(
    t.paidLateNote,
    "¿Creaste tu cuenta después del 12 de oct y no está unificada? Volvé atrás y elegí «No tengo cuenta».",
  );
  assert.doesNotMatch(
    `${t.freeDateTitle}\n${t.paidLateNote}\n${t.unifyIfAsked}\n${t.unifyStepLead}`,
    /SpaceXAI|oficial/i,
  );
});

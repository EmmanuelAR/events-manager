export type ClaimStep = 1 | 2 | 3 | 4;
export type ChoiceScreen = "main" | "free-date";
export type RedeemPath = "new" | "free-unsure" | "free-before" | "paid";
export type CreditLinkKind = "new" | "existing";

export type ClaimNav = {
  step: ClaimStep;
  choiceScreen: ChoiceScreen;
  path: RedeemPath | null;
};

export const initialClaimNav: ClaimNav = {
  step: 1,
  choiceScreen: "main",
  path: null,
};

export type ClaimNavAction =
  | { type: "verified-email" }
  | { type: "unlocked" }
  | { type: "choose-new" }
  | { type: "choose-free" }
  | { type: "choose-paid" }
  | { type: "free-no" }
  | { type: "free-yes" }
  | { type: "switch-to-new" }
  | { type: "back" }
  | { type: "reset-unlock" };

export function creditLinkKind(path: RedeemPath): CreditLinkKind {
  return path === "paid" ? "existing" : "new";
}

/**
 * Volver desde las 3 opciones o desde el código suelta los links.
 * Volver desde la pregunta de fecha, o desde el paso 4, los conserva.
 */
export function backClearsLinks(state: ClaimNav): boolean {
  if (state.step === 2) return true;
  return state.step === 3 && state.choiceScreen === "main";
}

export function claimNavReducer(
  state: ClaimNav,
  action: ClaimNavAction,
): ClaimNav {
  switch (action.type) {
    case "verified-email":
      if (state.step !== 1) return state;
      return { ...state, step: 2 };
    case "unlocked":
      return { step: 3, choiceScreen: "main", path: null };
    case "choose-new":
      if (state.step !== 3 || state.choiceScreen !== "main") return state;
      return { step: 4, choiceScreen: "main", path: "new" };
    case "choose-free":
      if (state.step !== 3 || state.choiceScreen !== "main") return state;
      return { step: 3, choiceScreen: "free-date", path: null };
    case "choose-paid":
      if (state.step !== 3 || state.choiceScreen !== "main") return state;
      return { step: 4, choiceScreen: "main", path: "paid" };
    case "free-no":
      if (state.step !== 3 || state.choiceScreen !== "free-date") return state;
      return { step: 4, choiceScreen: "free-date", path: "free-unsure" };
    case "free-yes":
      if (state.step !== 3 || state.choiceScreen !== "free-date") return state;
      return { step: 4, choiceScreen: "free-date", path: "free-before" };
    case "switch-to-new":
      if (state.step !== 4 || state.path !== "paid") return state;
      return { step: 4, choiceScreen: "main", path: "new" };
    case "back":
      if (state.step === 4) {
        if (state.path === "free-unsure" || state.path === "free-before") {
          return { step: 3, choiceScreen: "free-date", path: null };
        }
        return { step: 3, choiceScreen: "main", path: null };
      }
      if (state.step === 3 && state.choiceScreen === "free-date") {
        return { step: 3, choiceScreen: "main", path: null };
      }
      if (state.step === 3) {
        return { step: 2, choiceScreen: "main", path: null };
      }
      if (state.step === 2) {
        return { step: 1, choiceScreen: "main", path: null };
      }
      return state;
    case "reset-unlock":
      return { ...state, choiceScreen: "main", path: null };
    default:
      return state;
  }
}

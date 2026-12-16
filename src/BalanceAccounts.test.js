import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "./App";
import BrowserApp from "./BrowserApp";
import { ProfilePhoto } from "./AccountSettings";
import { useProfile } from "./ProfileSession";

jest.mock("./ProfileSession", () => ({
  ...jest.requireActual("./ProfileSession"),
  useProfile: jest.fn(),
}));

const originalFetch = global.fetch;
const originalWidth = window.innerWidth;

beforeEach(() => {
  window.history.replaceState({}, "", "/");
  window.scrollTo = jest.fn();
  localStorage.setItem("authenticated", "true");
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => [] }));
  useProfile.mockReturnValue({ profile: null, checking: false });
});

afterEach(() => {
  global.fetch = originalFetch;
  window.innerWidth = originalWidth;
  localStorage.clear();
});

const accountMenu = () => within(screen.getByRole("group", { name: "Balance accounts" }));
const cardArtwork = [
  ["Bank of Abyssinia card", "/cards/enku/bank-of-abyssinia.webp"],
  ["Dashen Bank card", "/cards/enku/dashen.webp"],
  ["Commercial Bank of Ethiopia card", "/cards/enku/cbe.webp"],
  ["Amhara Bank card", "/cards/enku/amhara.webp"],
  ["Abay Bank card", "/cards/enku/abay.webp"],
  ["Hibret Bank card", "/cards/enku/hibret.webp"],
  ["Tsehay Bank card", "/cards/enku/tsehay.webp"],
  ["Berhan Bank card", "/cards/enku/berhan.webp"],
  ["Telebirr card", "/cards/enku/telebirr.webp"]
];

function expectIssuerMark(mark, filename) {
  expect(mark).toHaveAttribute("aria-hidden", "true");
  const image = mark.querySelector("img");
  if (!filename) {
    expect(mark).toHaveClass("is-placeholder");
    expect(image).toBeNull();
    return;
  }
  expect(image).toHaveAttribute("src", `/bank-logos/${filename}.webp`);
  expect(image).toHaveAttribute("alt", "");
}

const enkuBanks = ["bank_of_abyssinia", "dashen", "cbe", "amhara", "abay", "hibret", "tsehay", "berhan", "telebirr"];
const enkuMarkFiles = ["bank-of-abyssinia", "dashen", "cbe", "amhara", "abay", "hibret", "tsehay", "berhan", "telebirr"];
const dawitMarkFiles = ["bank-of-abyssinia", "telebirr", "dashen"];

function expectEnkuArtwork() {
  const images = screen.getAllByRole("img", { name: /^(Bank of Abyssinia|Dashen Bank|Commercial Bank of Ethiopia|Amhara Bank|Abay Bank|Hibret Bank|Tsehay Bank|Berhan Bank|Telebirr) card$/ });
  expect(images.map(image => [image.alt, image.getAttribute("src")])).toEqual(cardArtwork);
}

test("Yiss has a profile photo without a signed-in profile", () => {
  render(<ProfilePhoto personId="yiss" name="Yiss" />);
  expect(screen.getByAltText("Profile photo")).toHaveAttribute("src", "/profiles/yiss.jpg");
});

test("guest Balance shows the original cards without any private reads or selector", async () => {
  window.innerWidth = 390;
  const readEnkuBalances = jest.fn();
  useProfile.mockReturnValue({ profile: null, checking: false, readEnkuBalances });
  await act(async () => render(<App />));

  expect(screen.getByRole("button", { name: "Transactions" })).toHaveAttribute("aria-current", "page");
  expect(window.location.pathname).toBe("/transactions");
  const navigation = screen.getByRole("navigation", { name: "Main navigation" });
  expect(within(navigation).getAllByRole("button").slice(0, 2).map(button => button.textContent))
    .toEqual(["Transactions", "Balance"]);
  fireEvent.click(within(navigation).getByRole("button", { name: "Balance" }));
  expect(within(navigation).getByRole("button", { name: "Balance" })).toHaveAttribute("aria-current", "page");
  expect(screen.queryByRole("group", { name: "Balance accounts" })).not.toBeInTheDocument();
  const cards = screen.getAllByRole("img", { name: /^(Main bank card|Telebirr card|Dashen Bank card)$/ });
  expect(cards.map(card => [card.alt, card.getAttribute("src")]))
    .toEqual([["Main bank card", "/card.png"], ["Telebirr card", "/card3.png"], ["Dashen Bank card", "/cards/dawit/teal.webp"]]);

  expect(readEnkuBalances).not.toHaveBeenCalled();
  expect(screen.queryByAltText("Apollo bank card")).not.toBeInTheDocument();
});

test("mobile headers follow the page and the theme survives reopening", async () => {
  window.innerWidth = 390;
  const view = await act(async () => render(<App />));

  const transactionHeader = screen.getByRole("banner");
  expect(within(transactionHeader).getByAltText("Bank of Abyssinia")).toBeInTheDocument();
  expect(within(transactionHeader).getByRole("img", { name: "Dawit" })).toBeInTheDocument();
  expect(within(transactionHeader).queryByText("Dawit")).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Balance" }));
  const balanceHeader = within(screen.getByRole("banner"));
  expect(balanceHeader.getByRole("img", { name: "Bank Tracker" })).toHaveAttribute("src", "/logoTop.png");
  expect(screen.queryByRole("group", { name: "Balance accounts" })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Construction" }));
  const constructionHeader = within(screen.getByRole("banner"));
  expect(constructionHeader.getByRole("img", { name: "Enku Atnafu" })).toBeInTheDocument();
  expect(constructionHeader.queryByText("Enku Atnafu")).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  fireEvent.click(screen.getByRole("button", { name: "Switch to dark mode" }));
  expect(document.documentElement).toHaveAttribute("data-app-theme", "dark");
  view.unmount();
  await act(async () => render(<App />));
  expect(document.documentElement).toHaveAttribute("data-app-theme", "dark");
  fireEvent.click(screen.getByRole("button", { name: "Switch to light mode" }));
  expect(document.documentElement).toHaveAttribute("data-app-theme", "light");
});

test("desktop shows only Enku's observed bank balances and updates without reloading", async () => {
  window.innerWidth = 1280;
  localStorage.removeItem("authenticated");
  const observed_at = "2026-12-07T15:00:00.000Z";
  let balances = [];
  const readEnkuBalances = jest.fn(async () => ({ balances }));
  useProfile.mockReturnValue({ profile: { username: "enku", name: "Enku Atnafu" }, checking: false, readEnkuBalances });
  await openEntry("/balance");

  expect(accountMenu().getByRole("button", { name: "Enku Atnafu" })).toBeInTheDocument();
  expect(screen.getAllByText("No balance yet")).toHaveLength(9);
  expectEnkuArtwork();
  const tints = screen.getAllByRole("article").map(card =>
    card.dataset.enkuTheme);
  expect(tints).toEqual(enkuBanks);
  screen.getAllByRole("article").forEach((card, index) => {
    expectIssuerMark(card.querySelector(".desktop-balance-identity .account-identity-mark"), enkuMarkFiles[index]);
  });
  const overview = screen.getByRole("region", { name: "Balance overview" });
  expect(overview).toHaveAttribute("data-enku-theme", "bank_of_abyssinia");
  expect(within(overview).getByText("No ETB balances yet")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Select Commercial Bank of Ethiopia" }));
  expect(overview).toHaveAttribute("data-enku-theme", "cbe");
  expect(screen.queryByText("Live Bank State (Apollo)")).not.toBeInTheDocument();
  expect(readEnkuBalances).toHaveBeenCalledTimes(1);
  const submittedAt = performance.now();
  balances = [
    { bank: "dashen", currency: "ETB", amount_minor: 654321, observed_at },
    { bank: "amhara", currency: "ETB", amount_minor: 8765, observed_at },
    { bank: "telebirr", currency: "ETB", amount_minor: 0, observed_at }
  ];
  const dashen = within(screen.getByRole("article", { name: "Dashen Bank" }));
  const telebirr = within(screen.getByRole("article", { name: "Telebirr" }));
  await waitFor(() => expect(dashen.getByText("ETB 6,543.21")).toBeInTheDocument(), { timeout: 7500 });
  console.info(`Observed synthetic Balance update after ${Math.round(performance.now() - submittedAt)} ms`);
  expect(dashen.getByText("Observed").nextSibling).toHaveAttribute("datetime", observed_at);
  expect(telebirr.getByText("ETB 0.00")).toBeInTheDocument();
  const amhara = within(screen.getByRole("article", { name: "Amhara Bank" }));
  expect(amhara.getByText("ETB 87.65")).toBeInTheDocument();
  expect(amhara.getByText("Observed").nextSibling).toHaveAttribute("datetime", observed_at);
  expect(within(screen.getByRole("article", { name: "Commercial Bank of Ethiopia" })).getByText("No balance yet")).toBeInTheDocument();

  expect(accountMenu().getByRole("button", { name: "Enku Atnafu" })).toBeInTheDocument();
  expect(screen.queryByAltText("Bank Card Back")).not.toBeInTheDocument();
}, 10000);


const dawitProfile = { username: "dawit", apollo_access: true, interest_access: true };
const enkuProfile = { username: "enku", apollo_access: false, interest_access: false };
const appEntry = () => <BrowserApp AppComponent={App} />;

async function openEntry(path) {
  window.history.replaceState({}, "", path);
  return act(async () => render(appEntry()));
}

test.each([390,1280])("only Dawit sees the combined ETB on both family overviews at %i px", async width => {
  window.innerWidth = width;
  const row = (bank, amount_minor, currency="ETB") => ({bank, amount_minor, currency, observed_at:"2026-12-10T10:00:00Z"});
  const readEnkuBalances = jest.fn(async () => ({balances:[row("cbe",9901),row("dashen",100),row("abay",500,"USD")], events:[]}));
  const readHistory = jest.fn(async owner => ({balances:owner === "yiss" ? [row("cbe",999),row("dashen",5000)] : [], events:[]}));
  const context = {checking:false, readEnkuBalances, readHistory};
  const label = "Enku and Yiss combined";
  for (const profile of [enkuProfile, {username:"yiss"}]) {
    useProfile.mockReturnValue({...context, profile});
    const entry = await openEntry("/balance");
    expect(screen.queryByLabelText(label)).toBeNull();
    if (profile === enkuProfile) expect(readHistory).not.toHaveBeenCalledWith("yiss");
    else expect(readEnkuBalances).not.toHaveBeenCalled();
    entry.unmount();
    readEnkuBalances.mockClear();
  }
  useProfile.mockReturnValue({...context, profile:dawitProfile});
  await openEntry("/balance");
  expect(screen.queryByLabelText(label)).toBeNull();
  for (const [from, to, own] of [["Dawit","Enku Atnafu","100.01"],["Enku Atnafu","Yiss","9.99"]]) {
    fireEvent.click(accountMenu().getByRole("button",{name:from}));
    await act(async () => fireEvent.click(accountMenu().getByRole("button",{name:to})));
    const overview = within(screen.getByRole("region",{name:"Balance overview"}));
    expect(overview.getByText(own)).toBeInTheDocument();
    expect(overview.getByLabelText(label)).toHaveTextContent("ETB 110.00");
    fireEvent.click(overview.getByRole("button",{name:"Hide overview totals"}));
    expect(overview.getByLabelText(label)).not.toHaveTextContent("110.00");
    fireEvent.click(overview.getByRole("button",{name:"Show overview totals"}));
  }
});

test("Dawit's bottom plus follows Enku's active card and returns to receipts outside that view", async () => {
  window.innerWidth = 390;
  const proto = HTMLDialogElement.prototype;
  const {showModal,close} = proto;
  proto.showModal = function () { this.setAttribute("open",""); };
  proto.close = function () { this.removeAttribute("open"); };
  try {
    const addEnkuTransaction = jest.fn(async () => "saved");
    const readEnkuBalances = jest.fn(async () => ({events:[],balances:["cbe","telebirr"].map((bank,i) =>
      ({bank, currency:"ETB", amount_minor:10000*(i+1), observed_at:"2020-01-01T00:00:00Z"}))}));
    useProfile.mockReturnValue({profile:dawitProfile,checking:false,readEnkuBalances,addEnkuTransaction});
    const app = await openEntry("/balance");
    const nav = within(screen.getByRole("navigation",{name:"Main navigation"}));
    const plus = () => fireEvent.click(nav.getByRole("button",{name:"Add transaction"}));
    const switchTo = async (from,to) => {
      fireEvent.click(accountMenu().getByRole("button",{name:from}));
      await act(async () => fireEvent.click(accountMenu().getByRole("button",{name:to})));
    };
    await switchTo("Dawit","Enku Atnafu");
    const rail = app.container.querySelector(".balance-card-rail");
    setRailGeometry(rail);
    fireEvent.scroll(rail,{target:{scrollLeft:600}});
    plus();
    const entry = within(screen.getByRole("dialog",{name:/Add transaction.*Enku/}));
    expect(entry.getByRole("combobox")).toHaveValue("cbe");
    fireEvent.change(entry.getByLabelText("Amount (ETB)"),{target:{value:"25"}});
    expect(entry.getByText("ETB 75.00")).toBeInTheDocument();
    fireEvent.change(entry.getByRole("combobox"),{target:{value:"telebirr"}});
    fireEvent.click(entry.getByText("Deposit"));
    expect(entry.getByText("ETB 225.00")).toBeInTheDocument();
    fireEvent.click(entry.getByLabelText("Choose transaction date"));
    fireEvent.click(entry.getByText("Set date"));
    await act(async () => fireEvent.click(entry.getByText("Save transaction")));
    expect(addEnkuTransaction).toHaveBeenCalledWith(expect.objectContaining({
      p_bank:"telebirr",p_expected_minor:20000,p_signed_minor:2500
    }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await switchTo("Enku Atnafu","Yiss");
    plus();
    expect(screen.getByText("Add receipt")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Close"));
    await switchTo("Yiss","Enku Atnafu");
    await act(async () => fireEvent.click(nav.getByText("Transactions")));
    plus();
    expect(screen.getByText("Add receipt")).toBeInTheDocument();
  } finally {
    proto.showModal = showModal;
    proto.close = close;
  }
});

test.each([390,1280])("Enku manual entry previews fees and refreshes the selected card at %i px", async width => {
  window.innerWidth = width;
  const snapshot = { bank:"bank_of_abyssinia", amount_minor:200000, currency:"ETB", observed_at:"2020-01-01T00:00:00Z" };
  const readEnkuBalances = jest.fn(async () => ({ balances:[{...snapshot}], events:[] }));
  const addEnkuTransaction = jest.fn(async () => { snapshot.amount_minor = 76325; return "saved"; });
  useProfile.mockReturnValue({profile:enkuProfile, checking:false, readEnkuBalances, addEnkuTransaction});
  await openEntry("/balance");
  const card = width === 390 ? screen : within(screen.getByRole("article",{name:"Bank of Abyssinia"}));
  fireEvent.click(card.getByRole("button",{name:"Add transaction · Bank of Abyssinia"}));
  const amount = card.getByLabelText("Amount (ETB)");
  fireEvent.change(amount,{target:{value:"1234.50"}});
  expect(amount).toHaveValue("1,234.50");
  fireEvent.change(card.getByLabelText("Fees"),{target:{value:"2.25"}});
  expect(card.getByText("ETB 763.25")).toBeInTheDocument();
  fireEvent.click(card.getByRole("button",{name:"Choose transaction date"}));
  expect(screen.getAllByRole("spinbutton")).toHaveLength(3);
  fireEvent.click(screen.getByRole("button",{name:"Set date"}));
  await act(async () => fireEvent.click(card.getByRole("button",{name:"Save transaction"})));
  expect(addEnkuTransaction).toHaveBeenCalledWith(expect.objectContaining({
    p_bank:snapshot.bank, p_expected_minor:200000, p_signed_minor:-123450, p_fee_minor:225
  }));
  expect(card.queryByLabelText("Amount (ETB)")).toBeNull();
  expect(readEnkuBalances).toHaveBeenCalledTimes(2);
});

test.each([390,1280])("iPhone guide in Settings is available to Enku and Dawit at %i px", async width => {
  window.innerWidth = width;
  for (const profile of [dawitProfile, enkuProfile, {username:"yiss"}, null]) {
    useProfile.mockReturnValue({checking:false, profile});
    const entry = await openEntry("/settings");
    const summary = screen.queryByText("iPhone Shortcut guide");
    if (profile === dawitProfile || profile === enkuProfile) {
      fireEvent.click(summary);
      const guide = within(summary.closest("details"));
      expect(guide.getAllByRole("listitem")).toHaveLength(5);
      expect(guide.getAllByRole("link").map(a => a.getAttribute("href"))).toEqual([
        "/iphone-setup.html#bank_of_abyssinia", "/iphone-setup.html#cbe", "/iphone-setup.html#telebirr", "/Bank-Tracker-iPhone.txt"
      ]);
    } else expect(summary).toBeNull();
    entry.unmount();
  }
});

test.each([
  [390, enkuProfile, "Enku Atnafu", dawitProfile, "Dawit"],
  [1280, enkuProfile, "Enku Atnafu", dawitProfile, "Dawit"],
  [390, dawitProfile, "Dawit", enkuProfile, "Enku Atnafu"],
  [1280, dawitProfile, "Dawit", enkuProfile, "Enku Atnafu"],
])("Balance selector visibility persists independently at %i px for %o", async (width, viewer, own, other, target) => {
  window.innerWidth = width;
  localStorage.removeItem("authenticated");
  const signIn = profile => useProfile.mockReturnValue({ profile, checking: false });
  const go = path => act(async () => {
    window.history.pushState({}, "", path);
    fireEvent.popState(window);
  });
  const setting = () => screen.getByRole("button", { name: "Show family accounts on Balance" });
  const expectOwnOnly = () => {
    expect(screen.queryByRole("group", { name: "Balance accounts" })).not.toBeInTheDocument();
    expect(screen.getByAltText(viewer === enkuProfile ? "Dashen Bank card" :
      width < 900 ? "Main bank card" : "Bank Card Front")).toBeInTheDocument();
  };

  signIn(viewer);
  let entry = await openEntry("/balance");
  fireEvent.click(accountMenu().getByRole("button", { name: own }));
  await act(async () => { fireEvent.click(accountMenu().getByRole("button", { name: target })); });
  await go("/settings");
  expect(setting()).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(setting());
  await go("/balance");
  expectOwnOnly();
  entry.unmount();

  signIn(other);
  entry = await openEntry("/balance");
  expect(accountMenu().getByRole("button", { name: target })).toBeInTheDocument();
  entry.unmount();

  signIn(viewer);
  await openEntry("/balance");
  expectOwnOnly();
  await go("/settings");
  expect(setting()).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(setting());
  await go("/balance");
  fireEvent.click(accountMenu().getByRole("button", { name: own }));
  expect(accountMenu().getByRole("button", { name: target })).toBeInTheDocument();
});

test.each([390, 1280])("start pages persist separately across app entry at %s px", async (width) => {
  window.innerWidth = width;
  localStorage.removeItem("authenticated");
  useProfile.mockReturnValue({ profile: dawitProfile, checking: false });
  let entry = await openEntry("/settings");
  const setting = screen.getByRole("combobox", { name: "Start page" });
  expect(document.querySelector(".account-summary").compareDocumentPosition(setting))
    .toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  if (width < 900) {
    expect(screen.getByRole("combobox", { name: /Language/ }).compareDocumentPosition(setting))
      .toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  }
  expect(within(setting).getAllByRole("option").map(option => option.textContent))
    .toEqual(["Transactions", "Balance", "Construction"]);
  expect(setting).toHaveValue("transactions");
  fireEvent.change(setting, { target: { value: "balance" } });
  expect(window.location.pathname).toBe("/settings");
  entry.unmount();

  useProfile.mockReturnValue({ profile: enkuProfile, checking: false });
  entry = await openEntry("/settings");
  expect(screen.getByRole("combobox", { name: "Start page" })).toHaveValue("transactions");
  entry.unmount();

  useProfile.mockReturnValue({ profile: null, checking: true });
  entry = await openEntry("/");
  expect(screen.getByText("Checking session…")).toBeInTheDocument();
  expect(window.location.pathname).toBe("/");
  useProfile.mockReturnValue({ profile: enkuProfile, checking: false });
  await act(async () => entry.rerender(appEntry()));
  expect(window.location.pathname).toBe("/transactions");
  expect(screen.getByRole("button", { name: "Transactions" })).toHaveAttribute("aria-current", "page");
  entry.unmount();

  useProfile.mockReturnValue({ profile: dawitProfile, checking: false });
  entry = await openEntry("/");
  expect(window.location.pathname).toBe("/balance");
  expect(accountMenu().getByRole("button", { name: "Dawit" })).toBeInTheDocument();
  entry.unmount();

  entry = await openEntry("/balance?source=link#cards");
  expect(window.location.pathname + window.location.search + window.location.hash).toBe("/balance?source=link#cards");
  expect(accountMenu().getByRole("button", { name: "Dawit" })).toBeInTheDocument();
}, 12000);

test.each([390, 1280])("a stored preference cannot open a restricted route or bypass the app gate at %s px", async (width) => {
  window.innerWidth = width;
  const key = "bank-tracker:start-page:v1:enku";
  localStorage.setItem(key, "interest");
  localStorage.removeItem("authenticated");
  useProfile.mockReturnValue({ profile: enkuProfile, checking: false });
  let entry = await openEntry("/");
  expect(window.location.pathname).toBe("/transactions");
  expect(screen.getByRole("button", { name: "Transactions" })).toBeInTheDocument();
  entry.unmount();

  localStorage.setItem(key, "transactions");
  useProfile.mockReturnValue({ profile: null, checking: false });
  entry = await openEntry("/transactions");
  expect(screen.getByRole("heading", { name: "Welcome Back" })).toBeInTheDocument();
  expect(window.location.pathname).toBe("/transactions");
  entry.unmount();

  localStorage.setItem("authenticated", "true");
  useProfile.mockReturnValue({ profile: { username: "dawit", apollo_access: false }, checking: false });
  localStorage.setItem("bank-tracker:start-page:v1:dawit", "construction");
  entry = await openEntry("/");
  expect(window.location.pathname).toBe("/transactions");
  expect(screen.getByRole("button", { name: "Transactions" })).toHaveAttribute("aria-current", "page");
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  expect(screen.getByText("Sign in to choose a start page on this device.")).toBeInTheDocument();
  expect(screen.queryByRole("combobox", { name: "Start page" })).not.toBeInTheDocument();
});

test.each([390, 1280])("Enku shares the ledger but cannot preview Yiss or read private SMS at %i px", async width => {
  window.innerWidth = width;
  localStorage.removeItem("authenticated");
  localStorage.setItem("apollo_visibility_day", new Date().toISOString().slice(0, 10));
  const readHistory = jest.fn();
  const readEnkuBalances = jest.fn(async () => ({ balances: [] }));
  useProfile.mockReturnValue({ profile: enkuProfile, checking: false, readHistory, readEnkuBalances });
  const { container } = await openEntry("/");
  expect(window.location.pathname).toBe("/transactions");
  for (const name of ["Transactions", "Construction", "Settings"]) {
    expect(screen.getByRole("button", { name })).toBeInTheDocument();
  }
  expect(global.fetch).toHaveBeenCalled();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: width < 900 ? "Balance" : "Dashboard" })));
  expect(readEnkuBalances).toHaveBeenCalled();
  fireEvent.click(accountMenu().getByRole("button", { name: "Enku Atnafu" }));
  expect(accountMenu().queryByText("Yiss")).toBeNull();
  fireEvent.click(accountMenu().getByRole("button", { name: "Dawit" }));
  expect(accountMenu().queryByText("Yiss")).toBeNull();
  expect(screen.queryByText("BOA SMS balance")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Show account values" }));
  expect(screen.getAllByText(/1,209,518/).length).toBeGreaterThan(0);
  if (width < 900) {
    const rail = container.querySelector(".balance-card-rail");
    Object.defineProperty(rail, "clientWidth", { value: 300 });
    Array.from(rail.children).forEach((slide, index) => {
      Object.defineProperty(slide, "clientWidth", { value: 300 });
      Object.defineProperty(slide, "offsetLeft", { value: index * 300 });
    });
    fireEvent.scroll(rail, { target: { scrollLeft: 600 } });
    expect(screen.getByText("Dashen is locked")).toBeInTheDocument();
  } else {
    expect(screen.getByText(/Live Balance Locked/)).toBeInTheDocument();
  }
  expect(readHistory).not.toHaveBeenCalled();
});

test.each([390, 1280])("switching from Dawit viewing Yiss to Enku drops the prior owner at %i px", async width => {
  window.innerWidth = width;
  const readHistory = jest.fn(async () => ({ events:[], balances:[] }));
  useProfile.mockReturnValue({ profile: dawitProfile, checking: false, readHistory });
  const view = await openEntry("/balance");
  fireEvent.click(accountMenu().getByRole("button", { name: "Dawit" }));
  await act(async () => fireEvent.click(accountMenu().getByRole("button", { name: "Yiss" })));
  expect(readHistory).toHaveBeenCalledWith("yiss");
  readHistory.mockClear();
  useProfile.mockReturnValue({ profile: enkuProfile, checking: false, readHistory });
  await act(async () => view.rerender(appEntry()));
  expect(accountMenu().getByRole("button", { name: "Enku Atnafu" })).toBeInTheDocument();
  expect(accountMenu().queryByText("Yiss")).toBeNull();
  expect(readHistory).not.toHaveBeenCalled();
});

function setRailGeometry(element) {
  Object.defineProperty(element, "clientWidth", { value: 300 });
  Array.from(element.children).forEach((slide, index) => {
    Object.defineProperty(slide, "clientWidth", { value: 300 });
    Object.defineProperty(slide, "offsetLeft", { value: index * 300 });
  });
}

test.each([390, 1280])("the open account panel keeps the current owner first and highlights only that row at %i px", async width => {
  window.innerWidth = width;
  useProfile.mockReturnValue({ profile: dawitProfile, checking: false });
  await openEntry("/balance");
  for (const name of ["Dawit", "Enku Atnafu"]) {
    const current = accountMenu().getByRole("button", { name });
    expect(current).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(current);
    const panel = current.closest(".balance-owner-panel.is-open");
    const rows = within(panel).getAllByRole("button");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toBe(current);
    expect(rows.filter(row => row.hasAttribute("aria-current"))).toEqual([current]);
    if (name === "Dawit") fireEvent.click(accountMenu().getByRole("button", { name: "Enku Atnafu" }));
    else fireEvent.keyDown(current, { key: "Escape" });
  }
  expect(accountMenu().getAllByRole("button")).toHaveLength(1);
});

test("the mobile Balance header follows the active issuer in both card rails", async () => {
  window.innerWidth = 390;
  useProfile.mockReturnValue({ profile: dawitProfile, checking: false });
  const { container } = await openEntry("/balance");
  fireEvent.click(accountMenu().getByRole("button", { name: "Dawit" }));
  fireEvent.click(accountMenu().getByRole("button", { name: "Enku Atnafu" }));
  const rail = container.querySelector(".balance-card-rail");
  const dashboard = container.querySelector(".balance-dashboard");
  expect(screen.queryByRole("group", { name: "Select a card" })).not.toBeInTheDocument();
  const panel = within(container.querySelector(".balance-account-overview"));
  expect(panel.getByText("Available balance")).toBeInTheDocument();
  expect(panel.getByText("Observed").parentElement).toHaveClass("account-activity-row");
  setRailGeometry(rail);

  enkuBanks.forEach((bank, index) => {
    fireEvent.scroll(rail, { target: { scrollLeft: index * 300 } });
    expect(dashboard).toHaveAttribute("data-enku-theme", bank);
    expect(rail.children[index]).toHaveClass("is-active");
    expectIssuerMark(container.querySelector(".account-overview-head .account-identity-mark"), enkuMarkFiles[index]);
  });
  expect(container.querySelector(".balance-account-overview")).toHaveClass("is-telebirr");
  fireEvent.click(accountMenu().getByRole("button", { name: "Enku Atnafu" }));
  fireEvent.click(accountMenu().getByRole("button", { name: "Dawit" }));
  expect(container.querySelector(".balance-dashboard")).not.toHaveAttribute("data-enku-theme");
  expect(screen.queryByRole("region", { name: "Balance overview" })).not.toBeInTheDocument();
  const dawitRail = container.querySelector(".balance-card-rail");
  setRailGeometry(dawitRail);
  dawitMarkFiles.forEach((filename, index) => {
    fireEvent.scroll(dawitRail, { target: { scrollLeft: index * 300 } });
    expectIssuerMark(container.querySelector(".account-overview-head .account-identity-mark"), filename);
  });
});

test.each([390, 1280])("the overview counts each configured account once and separates currencies at %s px", async (width) => {
  window.innerWidth = width;
  const fresh = new Date(Date.now() - 60_000).toISOString();
  const older = new Date(Date.now() - 120_000).toISOString();
  const stale = new Date(Date.now() - 25 * 3_600_000).toISOString();
  const snapshot = (bank, currency, amount_minor, observed_at = fresh) => ({ bank, currency, amount_minor, observed_at });
  const balances = [
    snapshot("bank_of_abyssinia", "ETB", 12550),
    snapshot("bank_of_abyssinia", "ETB", 17499, older),
    snapshot("dashen", "ETB", 2350),
    snapshot("cbe", "USD", 789),
    snapshot("amhara", "JPY", 500),
    snapshot("abay", "ETB", 65000, stale),
    snapshot("unknown", "ETB", 50),
    snapshot("telebirr", "ETB", 100, "invalid")
  ];
  const readEnkuBalances = jest.fn(async () => ({ balances }));
  useProfile.mockReturnValue({ profile: enkuProfile, checking: false, readEnkuBalances });
  await openEntry("/balance");
  const overview = within(screen.getByRole("region", { name: "Balance overview" }));
  expect(overview.getByText("799.00")).toBeInTheDocument();
  expect(overview.getByText("USD").nextSibling).toHaveTextContent("7.89");
  expect(overview.getByText("JPY").nextSibling).toHaveTextContent("500");
  expect(overview.getByRole("heading", { name: "Total ETB" })).toBeInTheDocument();
  expect(overview.getByText("4 live · 5 not live")).toBeInTheDocument();
  expect(overview.getByRole("img", { name: "Fayda card specimen" }))
    .toHaveAttribute("src", "/cards/enku/fayda-specimen.webp");
  fireEvent.click(overview.getByRole("button", { name: "Hide overview totals" }));
  expect(overview.queryByText("799.00")).not.toBeInTheDocument();
  expect(overview.queryByText("7.89")).not.toBeInTheDocument();
  fireEvent.click(overview.getByRole("button", { name: "Show overview totals" }));
  expect(overview.getByText("799.00")).toBeInTheDocument();
});

test.each([390, 1280])("manual balances contribute to the total without counting as live at %s px", async (width) => {
  window.innerWidth = width;
  const readEnkuBalances = jest.fn(async () => ({ balances: [
    { bank: "bank_of_abyssinia", currency: "ETB", amount_minor: 3700, observed_at: null, manual: true },
    { bank: "dashen", currency: "ETB", amount_minor: 250, observed_at: new Date().toISOString(), manual: true }
  ] }));
  useProfile.mockReturnValue({ profile: enkuProfile, checking: false, readEnkuBalances });
  await openEntry("/balance");

  const card = within(width < 900
    ? document.querySelector(".balance-account-overview")
    : screen.getByRole("article", { name: "Bank of Abyssinia" }));
  expect(await card.findByText(width < 900 ? "37.00" : "ETB 37.00")).toBeInTheDocument();
  expect(card.getByText("Manual observation")).toBeInTheDocument();
  expect(card.getByText("Observation date unknown")).toBeInTheDocument();
  const overview = within(screen.getByRole("region", { name: "Balance overview" }));
  expect(overview.getByText("39.50")).toBeInTheDocument();
  expect(overview.getByText("0 live · 9 not live")).toBeInTheDocument();
});

test.each([390, 1280])("signed-in Dawit can open Enku’s balances at %s px", async (width) => {
  window.innerWidth = width;
  localStorage.removeItem("authenticated");
  const observed_at = new Date().toISOString();
  const readEnkuBalances = jest.fn(async () => ({ balances: [
    { bank: "bank_of_abyssinia", currency: "ETB", amount_minor: 24875, observed_at }
  ] }));
  useProfile.mockReturnValue({ profile: dawitProfile, checking: false, readEnkuBalances });
  await openEntry("/balance");
  expect(readEnkuBalances).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("248.75")).not.toBeInTheDocument();
  fireEvent.click(accountMenu().getByRole("button", { name: "Dawit" }));
  fireEvent.click(accountMenu().getByRole("button", { name: "Enku Atnafu" }));
  const overview = within(screen.getByRole("region", { name: "Balance overview" }));
  await expect(overview.findByText("248.75")).resolves.toBeInTheDocument();
  const cardBalance = within(width < 900
    ? document.querySelector(".balance-account-overview")
    : screen.getByRole("article", { name: "Bank of Abyssinia" }));
  expect(cardBalance.getByText(width < 900 ? "248.75" : "ETB 248.75")).toBeInTheDocument();
  expect(cardBalance.getByText("Observed").parentElement.querySelector("time"))
    .toHaveAttribute("datetime", observed_at);
  expect(readEnkuBalances).toHaveBeenCalledTimes(1);
  fireEvent.click(accountMenu().getByRole("button", { name: "Enku Atnafu" }));
  fireEvent.click(accountMenu().getByRole("button", { name: "Dawit" }));
  expect(screen.queryByText("248.75")).not.toBeInTheDocument();
});

const activityEvent = (bank, id, transaction_type = "deposit") => ({
  bank, id, transaction_type, amount: 12, balance_after: 25, sms_received_at: "2026-12-11T12:00:00Z"
});

test.each([390, 1280])("Dawit clears only the Enku card he opens, remembers it, and sees subsequent activity at %i px", async width => {
  window.innerWidth = width;
  const events = [activityEvent("cbe", "second", "withdrawal"), activityEvent("dashen", "other"),
    activityEvent("cbe", "first"), activityEvent("bank_of_abyssinia", "initial", "balance")];
  const readEnkuBalances = jest.fn(async () => ({ balances: [], events: [...events] }));
  useProfile.mockReturnValue({ profile: dawitProfile, checking: false, readEnkuBalances });
  const { container, unmount } = await openEntry("/balance");
  const selector = name => accountMenu().getByRole("button", { name });
  const title = "New transactions for Enku";
  expect(selector("Dawit")).toHaveAttribute("title", title);
  fireEvent.click(selector("Dawit"));
  expect(selector("Yiss")).not.toHaveAttribute("title");
  expect(selector("Enku Atnafu")).toHaveAttribute("title", title);
  fireEvent.click(selector("Enku Atnafu"));
  const pending = () => width === 390
    ? within(screen.getByRole("group", { name: "New transactions" })).getAllByRole("button")
    : screen.getAllByTitle("New transactions");
  expect(pending()).toHaveLength(2);
  if (width === 390) {
    const rail = container.querySelector(".balance-card-rail");
    setRailGeometry(rail);
    const jump = jest.fn(() => fireEvent.scroll(rail, { target: { scrollLeft: 600 } }));
    rail.children[2].scrollIntoView = jump;
    fireEvent.click(screen.getByRole("button", { name: "Commercial Bank of Ethiopia" }));
    expect(jump).toHaveBeenCalled();
  } else {
    fireEvent.click(screen.getByRole("button", { name: "Select Commercial Bank of Ethiopia" }));
  }
  await waitFor(() => expect(pending()).toHaveLength(1));
  expect(selector("Enku Atnafu")).toHaveAttribute("title", title);
  if (width === 390) {
    fireEvent.scroll(container.querySelector(".balance-card-rail"), { target: { scrollLeft: 300 } });
  } else {
    fireEvent.click(screen.getByRole("button", { name: "Select Dashen Bank" }));
  }
  await waitFor(() => expect(selector("Enku Atnafu")).not.toHaveAttribute("title"));
  unmount();
  await openEntry("/balance");
  expect(selector("Dawit")).not.toHaveAttribute("title");
  events.unshift(activityEvent("cbe", "third"));
  await act(async () => fireEvent(window, new Event("online")));
  expect(selector("Dawit")).toHaveAttribute("title", title);
});

test.each([enkuProfile, { username: "yiss" }, dawitProfile])("no markers for other logins or hidden Enku cards as %o", async profile => {
  window.innerWidth = 390;
  localStorage.setItem("bank-tracker:bank-cards:v1:dawit:enku", JSON.stringify([{ bank: "cbe", visible: false }]));
  const readEnkuBalances = jest.fn(async () => ({ balances: [], events: [activityEvent("cbe", "hidden")] }));
  useProfile.mockReturnValue({ profile, checking: false, readEnkuBalances });
  const { container } = await openEntry("/balance");
  expect(container.querySelector(".bank-activity-dot")).toBeNull();
  if (profile.username === "yiss") expect(readEnkuBalances).not.toHaveBeenCalled();
});

test.each([390, 1280])("private Fayda details use the original template and clear on sign-out at %s px", async (width) => {
  window.innerWidth = width;
  const readEnkuBalances = jest.fn(async () => ({ balances: [] }));
  const readEnkuFayda = jest.fn(async () => ({
    name: "Example Holder",
    birth_date: "2000-01-02",
    expiry_date: "2040-01-02",
    sex: "Male",
    portrait: "YWJj",
  }));
  useProfile.mockReturnValue({ profile: enkuProfile, checking: false, readEnkuBalances, readEnkuFayda });
  const entry = await openEntry("/balance");
  const overview = within(screen.getByRole("region", { name: "Balance overview" }));
  expect(await overview.findByText("Example Holder")).toBeInTheDocument();
  expect(overview.getByText("2000-01-02")).toBeInTheDocument();
  expect(overview.getByText("2040-01-02")).toBeInTheDocument();
  expect(overview.getByText("Male")).toBeInTheDocument();
  expect(overview.getByRole("img", { name: "Ethiopian Digital ID reference" }))
    .toHaveAttribute("src", "/cards/enku/fayda-specimen.webp");
  expect(overview.getByRole("img", { name: "Profile photo" }))
    .toHaveAttribute("src", "data:image/jpeg;base64,YWJj");
  expect(readEnkuFayda).toHaveBeenCalledTimes(1);

  useProfile.mockReturnValue({ profile: null, checking: false, readEnkuBalances, readEnkuFayda });
  entry.rerender(appEntry());
  expect(screen.queryByText("Example Holder")).not.toBeInTheDocument();
});

test("the overview displays a stored zero and clears private values on sign-out", async () => {
  window.innerWidth = 1280;
  const readEnkuBalances = jest.fn(async () => ({ balances: [
    { bank: "telebirr", currency: "ETB", amount_minor: 0, observed_at: new Date().toISOString() }
  ] }));
  useProfile.mockReturnValue({ profile: enkuProfile, checking: false, readEnkuBalances });
  const view = await openEntry("/balance");
  expect(within(screen.getByRole("region", { name: "Balance overview" })).getByText("0.00")).toBeInTheDocument();
  useProfile.mockReturnValue({ profile: null, checking: false, readEnkuBalances });
  await act(async () => view.rerender(appEntry()));
  expect(screen.queryByRole("group", { name: "Balance accounts" })).not.toBeInTheDocument();
  expect(screen.queryByText("0.00")).not.toBeInTheDocument();
  expect(readEnkuBalances).toHaveBeenCalledTimes(1);
});

test.each([390, 1280])("signed-in profiles keep independent card orders and visibility at %s px", async width => {
  window.innerWidth = width;
  useProfile.mockReturnValue({ profile: dawitProfile, checking: false });
  const bankSettings = () => within(screen.getByRole("region", { name: "Bank cards" }));
  const cardNames = () => bankSettings().getAllByRole("listitem").map(row => row.textContent);
  let entry = await openEntry("/settings");
  const startPage = screen.getByRole("combobox", { name: "Start page" });
  const cardSection = screen.getByRole("region", { name: "Bank cards" });
  expect(startPage.compareDocumentPosition(cardSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  if (width < 900) {
    expect(cardSection.compareDocumentPosition(entry.container.querySelector(".settings-people"))
      & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
  expect(cardNames()).toEqual(["Bank of Abyssinia", "Telebirr", "Dashen Bank"]);
  fireEvent.click(bankSettings().getByRole("button", { name: "Move up Telebirr" }));
  fireEvent.click(bankSettings().getByRole("button", { name: "Show card Dashen Bank" }));
  expect(cardNames()).toEqual(["Telebirr", "Bank of Abyssinia", "Dashen Bank"]);
  expect(bankSettings().getByRole("button", { name: "Show card Dashen Bank" })).toHaveAttribute("aria-pressed", "false");
  entry.unmount();

  entry = await openEntry("/balance");
  expect(screen.getAllByRole("img", { name: /^(Main bank card|Telebirr card|Bank Card Front|Bank Card Back|Dashen Bank card)$/i })
    .map(card => card.getAttribute("src"))).toEqual(["/card3.png", "/card.png"]);
  entry.unmount();

  const observed_at = new Date().toISOString();
  const readEnkuBalances = jest.fn(async () => ({ balances: [
    { bank: "bank_of_abyssinia", currency: "ETB", amount_minor: 12500, observed_at },
    { bank: "telebirr", currency: "ETB", amount_minor: 3000, observed_at }
  ] }));
  useProfile.mockReturnValue({ profile: enkuProfile, checking: false, readEnkuBalances });
  entry = await openEntry("/settings");
  expect(cardNames()).toEqual(["Bank of Abyssinia", "Dashen Bank", "Commercial Bank of Ethiopia", "Amhara Bank", "Abay Bank",
    "Hibret Bank", "Tsehay Bank", "Berhan Bank", "Telebirr"]);
  fireEvent.click(bankSettings().getByRole("button", { name: "Move up Telebirr" }));
  expect(cardNames().slice(-2)).toEqual(["Telebirr", "Berhan Bank"]);
  bankSettings().getAllByRole("button", { name: /^Show card / }).forEach(toggle => fireEvent.click(toggle));
  expect(bankSettings().getAllByRole("button", { name: /^Show card / })).toHaveLength(9);
  entry.unmount();

  entry = await openEntry("/balance");
  expect(screen.getByText("No bank cards are shown.")).toBeInTheDocument();
  expect(screen.queryByRole("img", { name: "Bank of Abyssinia card" })).not.toBeInTheDocument();
  expect(within(screen.getByRole("region", { name: "Balance overview" })).getByText("155.00")).toBeInTheDocument();
  expect(readEnkuBalances).toHaveBeenCalled();
  entry.unmount();

  entry = await openEntry("/settings");
  expect(bankSettings().getByRole("button", { name: "Show card Telebirr" })).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(bankSettings().getByRole("button", { name: "Show card Telebirr" }));
  entry.unmount();

  entry = await openEntry("/balance");
  expect(screen.getByRole("img", { name: "Telebirr card" })).toHaveAttribute("src", "/cards/enku/telebirr.webp");
  expect(screen.queryByRole("img", { name: "Bank of Abyssinia card" })).not.toBeInTheDocument();
  entry.unmount();

  useProfile.mockReturnValue({ profile: dawitProfile, checking: false });
  await openEntry("/settings");
  expect(cardNames()).toEqual(["Telebirr", "Bank of Abyssinia", "Dashen Bank"]);
  expect(bankSettings().getByRole("button", { name: "Show card Dashen Bank" })).toHaveAttribute("aria-pressed", "false");
  expect(bankSettings().queryByRole("button", { name: "Show card Apollo" })).not.toBeInTheDocument();
});

test("Dawit's old card visibility carries forward, and guests cannot edit card choices", async () => {
  window.innerWidth = 390;
  localStorage.setItem("bank-tracker:pwa-preferences:v1", JSON.stringify({ visibleCards: { apollo: false } }));
  useProfile.mockReturnValue({ profile: dawitProfile, checking: false });
  let entry = await openEntry("/settings");
  expect(within(screen.getByRole("region", { name: "Bank cards" })).getByRole("button", { name: "Show card Dashen Bank" })).toHaveAttribute("aria-pressed", "false");
  entry.unmount();

  useProfile.mockReturnValue({ profile: null, checking: false });
  await openEntry("/settings");
  const settings = within(screen.getByRole("region", { name: "Bank cards" }));
  expect(settings.getByText("Sign in to manage your bank cards.")).toBeInTheDocument();
  expect(settings.queryByRole("button", { name: /^Show card / })).not.toBeInTheDocument();
});

test.each([390, 1280])("each viewer can independently order and hide other profiles' cards at %i px", async width => {
  window.innerWidth = width;
  const signIn = profile => useProfile.mockReturnValue({ profile, checking: false });
  const settings = () => within(screen.getByRole("region", { name: "Bank cards" }));
  const click = name => fireEvent.click(settings().getByRole("button", { name }));
  const names = () => settings().getAllByRole("listitem").map(item => item.textContent);
  const show = (from, to) => {
    fireEvent.click(accountMenu().getByRole("button", { name: from }));
    fireEvent.click(accountMenu().getByRole("button", { name: to }));
  };
  const artwork = () => screen.getAllByRole("img").map(card => card.getAttribute("src"))
    .filter(src => /^\/cards\/(enku|dawit)\/|^\/card[23]?\.png$/.test(src || ""));
  const ownKey = "bank-tracker:bank-cards:v1:enku";
  const original = JSON.stringify([{bank:"telebirr", visible:true}, {bank:"dashen", visible:false}]);
  localStorage.setItem(ownKey, original);

  signIn(dawitProfile);
  let entry = await openEntry("/settings");
  click("Enku");
  expect(names().slice(0, 2)).toEqual(["Bank of Abyssinia", "Dashen Bank"]);
  click("Move up Dashen Bank");
  click("Show card Commercial Bank of Ethiopia");
  click("Yiss");
  expect(names()).toEqual(["Bank of Abyssinia", "Commercial Bank of Ethiopia"]);
  click("Move up Commercial Bank of Ethiopia");
  click("Dawit");
  expect(names()).toEqual(["Bank of Abyssinia", "Telebirr", "Dashen Bank"]);
  expect(localStorage.getItem(ownKey)).toBe(original);
  entry.unmount();

  signIn(enkuProfile);
  entry = await openEntry("/settings");
  expect(settings().queryByRole("button", { name: "Yiss" })).toBeNull();
  expect(names()[0]).toBe("Telebirr");
  expect(settings().getByRole("button", { name: "Show card Dashen Bank" })).toHaveAttribute("aria-pressed","false");
  click("Dawit");
  click("Move up Telebirr");
  click("Show card Dashen Bank");
  entry.unmount();

  entry = await openEntry("/balance");
  expect(artwork()[0]).toBe("/cards/enku/telebirr.webp");
  expect(artwork()).not.toContain("/cards/enku/dashen.webp");
  expect(artwork()).toContain("/cards/enku/cbe.webp");
  show("Enku Atnafu", "Dawit");
  expect(artwork()).toEqual(["/card3.png", "/card.png"]);
  entry.unmount();

  signIn(dawitProfile);
  entry = await openEntry("/balance");
  expect(artwork()).toEqual(["/card.png", "/card3.png", "/cards/dawit/teal.webp"]);
  show("Dawit", "Enku Atnafu");
  expect(artwork().slice(0, 2)).toEqual(["/cards/enku/dashen.webp", "/cards/enku/bank-of-abyssinia.webp"]);
  expect(artwork()).not.toContain("/cards/enku/cbe.webp");
  show("Enku Atnafu", "Yiss");
  expect(artwork()[0]).toBe("/cards/enku/cbe.webp");
  entry.unmount();

  signIn({username:"yiss"});
  await openEntry("/settings");
  expect(settings().queryByRole("group", { name: "Cards by account" })).toBeNull();
  expect(names()).toEqual(["Bank of Abyssinia", "Commercial Bank of Ethiopia"]);
}, 15000);

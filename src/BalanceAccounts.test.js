import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "./App";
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
  ["Telebirr card", "/cards/enku/telebirr.webp"]
];

function expectEnkuArtwork() {
  const images = screen.getAllByRole("img", { name: /^(Bank of Abyssinia|Dashen Bank|Commercial Bank of Ethiopia|Amhara Bank|Abay Bank|Telebirr) card$/ });
  expect(images.map(image => [image.alt, image.getAttribute("src")])).toEqual(cardArtwork);
}

test("Yiss has a profile photo without a signed-in profile", () => {
  render(<ProfilePhoto personId="yiss" name="Yiss" />);
  expect(screen.getByAltText("Profile photo")).toHaveAttribute("src", "/profiles/yiss.jpg");
});

test("mobile shows Dawit's original cards and previews Enku's six cards without a private read", async () => {
  window.innerWidth = 390;
  const readEnkuBalances = jest.fn();
  useProfile.mockReturnValue({ profile: { username: "dawit" }, checking: false, readEnkuBalances });
  await act(async () => render(<App />));

  expect(screen.getByRole("button", { name: "Balance" })).toHaveAttribute("aria-current", "page");
  const navigation = screen.getByRole("navigation", { name: "Main navigation" });
  expect(within(navigation).getAllByRole("button").slice(0, 2).map(button => button.textContent))
    .toEqual(["Balance", "Transactions"]);
  const dawit = accountMenu().getByRole("button", { name: "Dawit" });
  expect(dawit).toHaveAttribute("aria-expanded", "false");
  expect(accountMenu().queryByRole("button", { name: "Enku Atnafu" })).not.toBeInTheDocument();
  const cards = screen.getAllByRole("img", { name: /^(Main bank card|Telebirr card|Apollo bank card)$/ });
  expect(cards.map(card => [card.alt, card.getAttribute("src")]))
    .toEqual([["Main bank card", "/card.png"], ["Telebirr card", "/card3.png"], ["Apollo bank card", "/card2.png"]]);

  fireEvent.click(dawit);
  fireEvent.click(accountMenu().getByRole("button", { name: "Enku Atnafu" }));
  const enku = accountMenu().getByRole("button", { name: "Enku Atnafu" });
  expect(enku).toHaveAttribute("aria-expanded", "false");
  expect(screen.getByText("No balance yet")).toBeInTheDocument();
  expectEnkuArtwork();
  expect(readEnkuBalances).not.toHaveBeenCalled();
  expect(screen.queryByAltText("Apollo bank card")).not.toBeInTheDocument();
  expect(screen.queryByText("Bank Account Number")).not.toBeInTheDocument();

  fireEvent.click(enku);
  fireEvent.keyDown(enku, { key: "Escape" });
  expect(enku).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(enku);
  fireEvent.click(accountMenu().getByRole("button", { name: "Dawit" }));
  expect(screen.getByAltText("Apollo bank card")).toBeInTheDocument();
});

test("mobile headers follow the page and the theme survives reopening", async () => {
  window.innerWidth = 390;
  const view = await act(async () => render(<App />));
  expect(screen.queryByRole("banner")).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Transactions" }));
  const transactionHeader = screen.getByRole("banner");
  expect(within(transactionHeader).getByAltText("Bank of Abyssinia")).toBeInTheDocument();
  expect(within(transactionHeader).getByRole("img", { name: "Dawit" })).toBeInTheDocument();
  expect(within(transactionHeader).queryByText("Dawit")).not.toBeInTheDocument();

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
  await act(async () => render(<App />));

  const enku = accountMenu().getByRole("button", { name: "Enku Atnafu" });
  expect(within(enku).getByAltText("Profile photo")).toHaveAttribute("src", "/profiles/enku.jpg");
  expect(enku).toHaveAttribute("aria-expanded", "false");
  expect(screen.getAllByText("No balance yet")).toHaveLength(6);
  expectEnkuArtwork();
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

  fireEvent.click(enku);
  fireEvent.click(accountMenu().getByRole("button", { name: "Dawit" }));
  const cards = screen.getAllByRole("img", { name: /^(Bank Card Front|Telebirr Card|Bank Card Back)$/ });
  expect(cards.map(card => [card.alt, card.getAttribute("src")]))
    .toEqual([["Bank Card Front", "/card.png"], ["Telebirr Card", "/card3.png"], ["Bank Card Back", "/card2.png"]]);
  expect(screen.queryByText("ETB 6,543.21")).not.toBeInTheDocument();
}, 10000);

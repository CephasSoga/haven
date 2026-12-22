/**
 * Haven's payment page (pay.html), the "default payment link" in Paddle. Paddle sends people here with a transaction
 * (?_ptxn=txn_…) made by the billing function, or to update their card; Paddle.js opens its checkout on top.
 *
 * VITE_PADDLE_CLIENT_TOKEN is Paddle's client-side token, public by design. One that starts with "test_" is the
 * sandbox's, where no real money moves.
 */

type PaddleEvent = { name?: string };
type PaddleJs = {
  Environment: { set(env: "sandbox"): void };
  Initialize(options: { token: string; eventCallback?: (e: PaddleEvent) => void }): void;
  Checkout: { open(options: { transactionId: string }): void };
};

const TOKEN = import.meta.env.VITE_PADDLE_CLIENT_TOKEN as string | undefined;
const transaction = new URLSearchParams(location.search).get("_ptxn");

const title = document.getElementById("title")!;
const message = document.getElementById("message")!;
const again = document.getElementById("again") as HTMLButtonElement;

let paid = false;

function onEvent(e: PaddleEvent) {
  if (e.name === "checkout.completed") {
    paid = true;
    title.textContent = "You're all set";
    message.textContent = "Thank you! You can close this page and go back to Haven. Plus switches on within a minute.";
    again.hidden = true;
  } else if (e.name === "checkout.closed" && !paid) {
    message.textContent = "Nothing was charged. You can pick up where you left off, or go back to Haven.";
    again.hidden = false;
  } else if (e.name === "checkout.error") {
    message.textContent = "The payment page couldn't open. Go back to Haven and try again from Settings.";
  }
}

function start() {
  if (!transaction) {
    message.textContent = "To get Haven Plus, open Haven and go to Settings → AI and Haven Plus.";
    return;
  }
  if (!TOKEN) {
    message.textContent = "Subscriptions aren't open yet.";
    return;
  }
  const script = document.createElement("script");
  script.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
  script.onerror = () => (message.textContent = "The payment page couldn't load. Check your connection, or turn off your ad blocker for this page, and reload.");
  script.onload = () => {
    const paddle = (window as unknown as { Paddle: PaddleJs }).Paddle;
    if (TOKEN.startsWith("test_")) paddle.Environment.set("sandbox");
    // Opens the checkout by itself for the transaction in the address.
    paddle.Initialize({ token: TOKEN, eventCallback: onEvent });
    message.textContent = "Complete your payment in the window on top of this page.";
    again.onclick = () => paddle.Checkout.open({ transactionId: transaction });
  };
  document.head.append(script);
}

start();

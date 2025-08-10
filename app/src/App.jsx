// src/App.jsx

import { useState, useEffect } from "react";
import { ethers } from "ethers";
import { parseUnits } from "viem";
import { FaEthereum, FaHashtag, FaGasPump, FaMagic } from "react-icons/fa";
import "./App.css";

const swapPairs = [
  {
    label: "NEP-141 USDC Base → NEP-141 USDC Arb",
    mode: "intents",
    fromLabel: "USDC (Base NEAR)",
    toLabel:   "USDC (Arb NEAR)",
    srcChain: "near",
    dstChain: "arb-near",
    fromToken: "nep141:base-…",
    toToken:   "nep141:arb-…"
  },
  {
    label: "USDC Base → USDC Ethereum",
    mode: "bicoswap",
    fromLabel: "USDC (Base)",
    toLabel:   "USDC (Ethereum)",
    srcChain: "base",
    dstChain: "ethereum",
    fromToken: "0x8335…",
    toToken:   "0xA0b8…"
  }
];

export default function App() {
  const [provider, setProvider] = useState(null);
  const [address, setAddress] = useState("");
  const [pair, setPair] = useState(swapPairs[1]);
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [quote, setQuote] = useState(null);
  const [fusionQuote, setFusionQuote] = useState(null);
  const [error, setError] = useState("");
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [execLoading, setExecLoading] = useState(false);

  useEffect(() => {
    if (window.ethereum) setProvider(new ethers.BrowserProvider(window.ethereum));
  }, []);

  const connectWallet = async () => {
    if (!provider) return alert("Install MetaMask");
    try {
      const accounts = await provider.send("eth_requestAccounts", []);
      setAddress(accounts[0]);
    } catch {
      setError("Connection failed");
    }
  };

  const validInput = recipient.trim() !== "" && !isNaN(parseFloat(amount)) && parseFloat(amount) > 0;

  useEffect(() => {
    setQuote(null);
    setFusionQuote(null);
    setError("");
  }, [pair]);

  const getQuote = async () => {
    setError("");
    setQuote(null);
    setFusionQuote(null);
    setQuoteLoading(true);

    if (pair.mode === "bicoswap") {
      const res = await fetch("http://localhost:8787/intent/bicoswap/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ recipient, amount }) });
      const data = await res.json();
      if (res.ok) setQuote({ mode: "bicoswap", fusionQuote: data.fusionQuote });
      else setError(data.error || "Quote failed");
    } else {
      const amountIn = parseUnits(amount, 6).toString();
      const res = await fetch("http://localhost:8787/intent/swap-smart", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ srcChain: pair.srcChain, dstChain: pair.dstChain, fromToken: pair.fromToken, toToken: pair.toToken, amountIn, recipient }) });
      const data = await res.json();
      if (res.ok) setQuote(data);
      else setError(data.error || "Quote failed");
    }

    setQuoteLoading(false);
  };

  const execute = async () => {
    if (!quote) return;
    setError("");
    setExecLoading(true);

    if (pair.mode === "bicoswap") {
      const res = await fetch("http://localhost:8787/intent/bicoswap/execute", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fusionQuote: quote.fusionQuote }) });
      const data = await res.json();
      if (res.ok) setQuote(data);
      else setError(data.error || "Execution failed");
    }

    setExecLoading(false);
  };

  return (
    <div className="App">
      <div className="header">
        <FaMagic className="icon-brand" />
        <h1>Gasless Cross-Chain Swap</h1>
      </div>

      <div className="container show-quote">
        <div className="form-panel">
          <button className="btn connect" onClick={connectWallet}>
            {address
              ? <span className="address">{address}</span>
              : <>🔌 Connect Wallet</>}
          </button>
          {error && <div className="error">{error}</div>}

          <div className="field">
            <label>Swap Pair</label>
            <select value={pair.label} onChange={e => setPair(swapPairs.find(s => s.label === e.target.value))}>
              {swapPairs.map(s => <option key={s.label}>{s.label}</option>)}
            </select>
          </div>

          <div className="token-row">
            <div className="token">
              <FaHashtag className="token-icon" /><div className="token-box">{pair.fromLabel}</div>
            </div>
            <div className="swap-icon">⇄</div>
            <div className="token">
              <FaEthereum className="token-icon" /><div className="token-box">{pair.toLabel}</div>
            </div>
          </div>

          <div className="field">
            <label>Recipient</label>
            <input type="text" value={recipient} onChange={e => setRecipient(e.target.value)} placeholder="0x… or yourname.near" />
          </div>

          <div className="field">
            <label>Amount</label>
            <input type="text" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.01" />
          </div>

          <div className="button-group">
            <button className="btn secondary" onClick={getQuote} disabled={!validInput || quoteLoading}>
              {quoteLoading ? "⏳ Quoting…" : <><FaGasPump /> Get Quote</>}
            </button>
            {pair.mode === "bicoswap" && (
              <button className="btn primary" onClick={execute} disabled={!quote || execLoading}>
                {execLoading ? "⏳ Executing…" : "🚀 Execute"}
              </button>
            )}
          </div>
        </div>

        <div className="quote-panel">
          <h2>{quote?.txHash ? <>✅ Execution</> : <>📝 Quote</>} Result</h2>
          {quote ? (
            <div className="quote-box">
              <pre>{JSON.stringify(quote, null, 2)}</pre>
              {quote.txHash && (
                <a className="link" href={`https://basescan.org/tx/${quote.txHash}`} target="_blank" rel="noreferrer">
                  View on BaseScan
                </a>
              )}
            </div>
          ) : (
            <div className="placeholder">Click “Get Quote” to see results</div>
          )}
        </div>
      </div>
    </div>
  );
}

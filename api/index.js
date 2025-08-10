// api/index.js

import "dotenv/config";
import Fastify from "fastify";
import cors from "@fastify/cors";
import { parseUnits, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { http } from "viem";
import { base } from "viem/chains";
import {
  toMultichainNexusAccount,
  createMeeClient
} from "@biconomy/abstractjs";

const fastify = Fastify({ logger: true });
await fastify.register(cors, { origin: true });

function requireEnv(name) {
  const val = process.env[name];
  if (!val) throw new Error(`Missing env var ${name}`);
  return val;
}

// Helper to deep-serialize BigInt => string
function safeJson(obj) {
  return JSON.parse(JSON.stringify(obj, (_, v) =>
    typeof v === "bigint" ? v.toString() : v
  ));
}

// 1) BicoSwap Quote Endpoint
fastify.post("/intent/bicoswap/quote", async (req, reply) => {
  try {
    const { recipient, amount } = req.body;
    if (!recipient || !amount) {
      return reply.code(400).send({ error: "recipient and amount required" });
    }

    const PK = requireEnv("PRIVATE_KEY");
    const ALCHEMY = requireEnv("ALCHEMY_KEY_BASE");

    const account = privateKeyToAccount(PK.startsWith("0x") ? PK : `0x${PK}`);
    const orchestrator = await toMultichainNexusAccount({
      chains: [base],
      transports: [http(ALCHEMY)],
      signer: account,
    });
    const meeClient = await createMeeClient({ account: orchestrator });

    const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
    const amt = BigInt(parseUnits(amount, 6).toString());

    const erc20Abi = parseAbi([
      "function transfer(address to, uint256 amount) returns (bool)"
    ]);

    const instr = await orchestrator.buildComposable({
      type: "default",
      data: {
        abi: erc20Abi,
        chainId: base.id,
        to: USDC,
        functionName: "transfer",
        args: [recipient, amt],
      },
    });

    const fusionQuote = await meeClient.getFusionQuote({
      instructions: [instr],
      trigger:      { chainId: base.id, tokenAddress: USDC, amount: amt },
      feeToken:     { address: USDC, chainId: base.id },
    });

    // Serialize BigInt fields to string
    return reply.send({ fusionQuote: safeJson(fusionQuote) });
  } catch (err) {
    fastify.log.error(err);
    return reply.code(500).send({ error: err.message });
  }
});

// 2) BicoSwap Execute Endpoint
fastify.post("/intent/bicoswap/execute", async (req, reply) => {
  try {
    const { fusionQuote } = req.body;
    if (!fusionQuote) {
      return reply.code(400).send({ error: "fusionQuote required" });
    }

    const PK = requireEnv("PRIVATE_KEY");
    const ALCHEMY = requireEnv("ALCHEMY_KEY_BASE");

    const account = privateKeyToAccount(PK.startsWith("0x") ? PK : `0x${PK}`);
    const orchestrator = await toMultichainNexusAccount({
      chains: [base],
      transports: [http(ALCHEMY)],
      signer: account,
    });
    const meeClient = await createMeeClient({ account: orchestrator });

    const { hash } = await meeClient.executeFusionQuote({ fusionQuote });
    const receipt = await meeClient.waitForSupertransactionReceipt({ hash });

    return reply.send({
      txHash: hash,
      explorerLinks: receipt.explorerLinks,
    });
  } catch (err) {
    fastify.log.error(err);
    return reply.code(500).send({ error: err.message });
  }
});

// 3) NEP-141 Intents Quote Endpoint (mock)
fastify.post("/intent/swap-smart", async (req, reply) => {
  try {
    const { srcChain, dstChain, amountIn } = req.body;
    const rawOut = BigInt(amountIn) * 95n / 100n;
    const formatted = (Number(rawOut) / 1e6).toFixed(6);
    return reply.send({
      mode: "intents",
      srcChain,
      dstChain,
      depositAddress: "0x742d35Cc6dB9BD3C5b9B5C3aa14D8e5f85d0a8C5",
      expectedAmountOut: rawOut.toString(),
      expectedAmountOutFormatted: `${formatted} USDC`,
      estimatedTime: "2-5 minutes",
      instructions: `Send ${(Number(amountIn)/1e6).toFixed(6)} USDC to deposit address`,
    });
  } catch (err) {
    fastify.log.error(err);
    return reply.code(500).send({ error: err.message });
  }
});

fastify.get("/health", () => ({ ok: true }));

const PORT = Number(process.env.PORT || 8787);
await fastify.listen({ port: PORT, host: "0.0.0.0" });

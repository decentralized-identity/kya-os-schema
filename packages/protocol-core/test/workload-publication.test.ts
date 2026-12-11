import { describe, expect, it } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { ed25519SignerFromJwk, type Ed25519PrivateJwk } from "@kya-os/mcp/card";
import {
  AgentDeploymentCredentialSchema,
  CREDENTIALS_CONTEXT,
  WORKLOAD_CONTEXT,
  issueAgentDeployment,
  type StatusEntry,
} from "@kya-os/mcp/spiffe";
import { WORKLOAD_CREDENTIAL_FORMS } from "@kya-os/mcp/wimse";

/**
 * The workload schemas are authored in this registry because `@kya-os/mcp`
 * validates them through Zod (`AgentDeploymentCredentialSchema`) and a closed
 * list (`WORKLOAD_CREDENTIAL_FORMS`) rather than shipping JSON Schema files.
 * This suite verifies runtime parity between the published JSON Schemas and
 * `@kya-os/mcp/spiffe` + `@kya-os/mcp/wimse` on every accepted and refused case,
 * including a credential minted live by `issueAgentDeployment`.
 */
const here = dirname(fileURLToPath(import.meta.url));
const schemasDir = join(here, "..", "..", "..", "schemas", "v1", "protocol");

function validatorOf(rel: string) {
  const schema = JSON.parse(readFileSync(join(schemasDir, rel), "utf8"));
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  return ajv.compile(schema);
}

type Json = Record<string, any>;

/** A deployment credential as `issueAgentDeployment` issues one, with every optional member. */
const ISSUED: Json = {
  "@context": [
    "https://www.w3.org/ns/credentials/v2",
    "https://kya-os.org/ns/workload/v1",
  ],
  id: "urn:uuid:0b7c1c53-93a8-4f0e-8d54-5b1f4a7f2c42",
  type: ["VerifiableCredential", "AgentDeploymentCredential"],
  issuer: "did:web:acme.example",
  validFrom: "2026-12-08T09:00:00.000Z",
  validUntil: "2027-03-08T09:00:00.000Z",
  credentialSubject: {
    id: "did:web:agents.example:planner",
    workload: { spiffeId: "spiffe://prod.example/ns/agents/sa/planner" },
    registration: {
      status: [
        {
          type: "BitstringStatusListEntry",
          statusPurpose: "suspension",
          statusListCredential: "https://acme.example/status/agents",
          statusListIndex: "4",
        },
      ],
    },
  },
  credentialStatus: [
    {
      type: "BitstringStatusListEntry",
      statusPurpose: "revocation",
      statusListCredential: "https://acme.example/status/deployments",
      statusListIndex: "17",
    },
    {
      type: "BitstringStatusListEntry",
      statusPurpose: "suspension",
      statusListCredential: "https://acme.example/status/deployments",
      statusListIndex: "18",
    },
  ],
  proof: {
    type: "DataIntegrityProof",
    cryptosuite: "eddsa-jcs-2022",
    created: "2026-12-08T09:00:00.000Z",
    verificationMethod: "did:web:acme.example#key-1",
    proofPurpose: "assertionMethod",
    proofValue:
      "z2FWoHjtiy1EyM6zMp7KEUK62BnBMaG8zzKnrUVtgduuTJoHdWi36vueiZwmSw8UXVHrwjf7WCv2zwnKAyQVFefDM",
    "@context": [
      "https://www.w3.org/ns/credentials/v2",
      "https://kya-os.org/ns/workload/v1",
    ],
  },
};

/** `ISSUED` with a change made to a copy of it. */
function changed(change: (credential: Json) => void): Json {
  const credential = structuredClone(ISSUED);
  change(credential);
  return credential;
}

const entry = (over: Json = {}): Json => ({
  type: "BitstringStatusListEntry",
  statusPurpose: "revocation",
  statusListCredential: "https://acme.example/status/deployments",
  statusListIndex: "1",
  ...over,
});

describe("agent deployment credential schema", () => {
  const validate = validatorOf("workload/agent-deployment-credential/v1.0.0.json");

  it("takes a credential as it is issued, and matches AgentDeploymentCredentialSchema", () => {
    expect(validate(ISSUED), JSON.stringify(validate.errors)).toBe(true);
    expect(AgentDeploymentCredentialSchema.safeParse(ISSUED).success).toBe(true);
  });

  it("takes a credential minted live by issueAgentDeployment, with the published contexts", async () => {
    const { privateKey } = generateKeyPairSync("ed25519");
    const signer = await ed25519SignerFromJwk({
      did: "did:web:acme.example",
      kid: "did:web:acme.example#key-1",
      privateJwk: privateKey.export({ format: "jwk" }) as Ed25519PrivateJwk,
    });
    const minted = await issueAgentDeployment(
      {
        agent: "did:web:agents.example:planner",
        workload: "spiffe://prod.example/ns/agents/sa/planner",
        validFrom: Date.parse("2026-12-08T09:00:00.000Z"),
        validUntil: Date.parse("2027-03-08T09:00:00.000Z"),
        registration: [
          entry({
            statusPurpose: "suspension",
            statusListCredential: "https://acme.example/status/agents",
            statusListIndex: "4",
          }) as StatusEntry,
        ],
        status: [entry() as StatusEntry],
      },
      signer,
    );
    expect(minted["@context"]).toEqual([CREDENTIALS_CONTEXT, WORKLOAD_CONTEXT]);
    expect(validate(minted), JSON.stringify(validate.errors)).toBe(true);
    expect(AgentDeploymentCredentialSchema.safeParse(minted).success).toBe(true);
  });

  it.each<[string, (credential: Json) => void]>([
    ["no end, no registration and no status", (c) => {
      delete c.validUntil;
      delete c.credentialSubject.registration;
      delete c.credentialStatus;
    }],
    ["a member it does not name, at each level", (c) => {
      c.extra = 1;
      c.credentialSubject.extra = 1;
      c.credentialSubject.workload.extra = 1;
    }],
    ["a date with a numeric offset", (c) => (c.validFrom = "2026-12-08T10:00:00+01:00")],
    ["no status entry of the deployment", (c) => (c.credentialStatus = [])],
    ["an index written with a leading zero", (c) => (c.credentialStatus = [entry({ statusListIndex: "01" })])],
    ["a two-bit entry with its four messages", (c) => (c.credentialStatus = [entry({
      statusSize: 2,
      statusMessage: ["0x0", "0x1", "0x2", "0x3"].map((status) => ({ status, message: status })),
    })])],
    ["a did:key agent", (c) => (c.credentialSubject.id = "did:key:z6MkhaXgBZDvotDkL5257faiztiGiC2QtKLGpbnnEGta2doK")],
  ])("takes %s, matching AgentDeploymentCredentialSchema", (_name, change) => {
    const credential = changed(change);
    expect(validate(credential), JSON.stringify(validate.errors)).toBe(true);
    expect(AgentDeploymentCredentialSchema.safeParse(credential).success).toBe(true);
  });

  it.each<[string, (credential: Json) => void]>([
    ["no id", (c) => delete c.id],
    ["no proof", (c) => delete c.proof],
    ["a third type", (c) => c.type.push("Other")],
    ["its types in the other order", (c) => c.type.reverse()],
    ["a third context", (c) => c["@context"].push("https://example.com/context")],
    ["no workload context", (c) => c["@context"].pop()],
    ["a trust domain alone as its workload", (c) => (c.credentialSubject.workload.spiffeId = "spiffe://prod.example")],
    ["a trust domain in capitals", (c) => (c.credentialSubject.workload.spiffeId = "spiffe://Prod.example/a")],
    ["a workload path that ends in a slash", (c) => (c.credentialSubject.workload.spiffeId = "spiffe://prod.example/a/")],
    ["a workload path with a .. segment", (c) => (c.credentialSubject.workload.spiffeId = "spiffe://prod.example/a/../b")],
    ["a workload with a query", (c) => (c.credentialSubject.workload.spiffeId = "spiffe://prod.example/a?b")],
    ["a date with no zone", (c) => (c.validFrom = "2026-12-08T09:00:00")],
    ["a date alone", (c) => (c.validFrom = "2026-12-08")],
    ["a leap second", (c) => (c.validFrom = "2026-12-31T23:59:60Z")],
    ["an issuer of another DID method", (c) => (c.issuer = "did:example:acme")],
    ["an agent that is no DID", (c) => (c.credentialSubject.id = "https://agents.example/planner")],
    ["a status entry of another purpose", (c) => (c.credentialStatus = [entry({ statusPurpose: "message" })])],
    ["a status entry of another type", (c) => (c.credentialStatus = [entry({ type: "StatusList2021Entry" })])],
    ["an index that is a number", (c) => (c.credentialStatus = [entry({ statusListIndex: 1 })])],
    ["a two-bit entry with no messages", (c) => (c.credentialStatus = [entry({ statusSize: 2 })])],
    ["a one-bit entry with three messages", (c) => (c.credentialStatus = [entry({
      statusMessage: ["0x0", "0x1", "0x2"].map((status) => ({ status, message: status })),
    })])],
    ["nine status entries", (c) => (c.credentialStatus = Array.from({ length: 9 }, () => entry()))],
    ["a registration with no status entry", (c) => (c.credentialSubject.registration = { status: [] })],
    ["a proof of another cryptosuite", (c) => (c.proof.cryptosuite = "ecdsa-jcs-2019")],
  ])("refuses %s, matching AgentDeploymentCredentialSchema", (_name, change) => {
    const credential = changed(change);
    expect(validate(credential)).toBe(false);
    expect(AgentDeploymentCredentialSchema.safeParse(credential).success).toBe(false);
  });

  // The count is 2 to the power of statusSize, which no JSON Schema keyword
  // states. The schema gives the least count, four, and the library refuses
  // this entry of three bits for giving fewer than eight.
  it("leaves the exact count of a larger entry's messages to a verifier", () => {
    const four = ["0x0", "0x1", "0x2", "0x3"].map((status) => ({ status, message: status }));
    const short = changed((c) => (c.credentialStatus = [entry({ statusSize: 2, statusMessage: four.slice(1) })]));
    const uncounted = changed((c) => (c.credentialStatus = [entry({ statusSize: 3, statusMessage: four })]));
    expect(validate(short)).toBe(false);
    expect(AgentDeploymentCredentialSchema.safeParse(short).success).toBe(false);
    expect(validate(uncounted)).toBe(true);
    expect(AgentDeploymentCredentialSchema.safeParse(uncounted).success).toBe(false);
  });
});

describe("workload credential form schema", () => {
  const validate = validatorOf("workload/credential-form/v1.0.0.json");

  it("names the exact forms exported by WORKLOAD_CREDENTIAL_FORMS, and no other", () => {
    const schema = JSON.parse(
      readFileSync(join(schemasDir, "workload/credential-form/v1.0.0.json"), "utf8"),
    ) as { oneOf: Array<{ const: string }> };
    expect(schema.oneOf.map((form) => form.const)).toEqual([...WORKLOAD_CREDENTIAL_FORMS]);
  });

  it.each([...WORKLOAD_CREDENTIAL_FORMS])("takes %s", (form) => {
    expect(validate(form), JSON.stringify(validate.errors)).toBe(true);
  });

  it.each(["x509", "X509-SVID", "wit+jwt", "wpt", "jwt", "", 1, null, ["wit"]])(
    "refuses %j",
    (form) => {
      expect(validate(form)).toBe(false);
    },
  );
});

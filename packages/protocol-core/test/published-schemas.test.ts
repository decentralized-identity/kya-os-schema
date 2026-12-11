import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const here = dirname(fileURLToPath(import.meta.url));
// repo root is three levels up from packages/protocol-core/test
const schemasDir = join(here, "..", "..", "..", "schemas", "v1", "protocol");

/**
 * The published protocol schemas, with the canonical `$id` each one must carry.
 * The host segment is asserted against the parameterized base URL default so a
 * host migration is caught here rather than shipping a dangling `$id`.
 */
const EXPECTED = [
  {
    file: "delegation/credential/v1.0.0.json",
    id: "https://schema.kya-os.org/v1/protocol/delegation/credential/v1.0.0",
    title: "KYA-OS Delegation Credential",
  },
  {
    file: "delegation/credential/v1.0.1.json",
    id: "https://schema.kya-os.org/v1/protocol/delegation/credential/v1.0.1",
    title: "KYA-OS Delegation Credential",
  },
  {
    file: "delegation/credential/v1.2.0.json",
    id: "https://schema.kya-os.org/v1/protocol/delegation/credential/v1.2.0",
    title: "KYA-OS Delegation Credential (W3C VC 2.0 + ZCAP-LD profile)",
  },
  {
    file: "delegation/credential/v1.1.0.json",
    id: "https://schema.kya-os.org/v1/protocol/delegation/credential/v1.1.0",
    title: "KYA-OS Delegation Credential (W3C VC 2.0 + ZCAP-LD profile)",
  },
  {
    file: "proof/detached/v1.0.0.json",
    id: "https://schema.kya-os.org/v1/protocol/proof/detached/v1.0.0",
    title: "KYA-OS Detached Proof",
  },
  {
    file: "proof/detached/v1.1.0.json",
    id: "https://schema.kya-os.org/v1/protocol/proof/detached/v1.1.0",
    title: "KYA-OS Detached Proof",
  },
  {
    file: "proof/detached/v1.2.0.json",
    id: "https://schema.kya-os.org/v1/protocol/proof/detached/v1.2.0",
    title: "KYA-OS Detached Proof",
  },
  {
    file: "proof/detached/v1.4.0.json",
    id: "https://schema.kya-os.org/v1/protocol/proof/detached/v1.4.0",
    title: "KYA-OS Detached Proof",
  },
  {
    file: "identity/card/v1.1.0.json",
    id: "https://schema.kya-os.org/v1/protocol/identity/card/v1.1.0",
    title: "KYA-OS Entity Card",
  },
  {
    file: "identity/card/v1.2.0.json",
    id: "https://schema.kya-os.org/v1/protocol/identity/card/v1.2.0",
    title: "KYA-OS Entity Card",
  },
  {
    file: "identity/card/v1.3.0.json",
    id: "https://schema.kya-os.org/v1/protocol/identity/card/v1.3.0",
    title: "KYA-OS Entity Card",
  },
  {
    file: "handshake/request/v1.0.0.json",
    id: "https://schema.kya-os.org/v1/protocol/handshake/request/v1.0.0",
    title: "KYA-OS Handshake Request",
  },
  {
    file: "handshake/response/v1.0.0.json",
    id: "https://schema.kya-os.org/v1/protocol/handshake/response/v1.0.0",
    title: "KYA-OS Handshake Response",
  },
  {
    file: "well-known/v1.0.0.json",
    id: "https://schema.kya-os.org/v1/protocol/well-known/v1.0.0",
    title: "KYA-OS Discovery Document",
  },
  {
    file: "delegation/status-list/v1.0.0.json",
    id: "https://schema.kya-os.org/v1/protocol/delegation/status-list/v1.0.0",
    title: "KYA-OS StatusList2021 Credential",
  },
  {
    file: "audit/record/v1.0.0.json",
    id: "https://schema.kya-os.org/v1/protocol/audit/record/v1.0.0",
    title: "KYA-OS Audit Record",
  },
  {
    file: "authorization/needs-authorization/v1.0.0.json",
    id: "https://schema.kya-os.org/v1/protocol/authorization/needs-authorization/v1.0.0",
    title: "KYA-OS Needs-Authorization Error",
  },
  {
    file: "workload/agent-deployment-credential/v1.0.0.json",
    id: "https://schema.kya-os.org/v1/protocol/workload/agent-deployment-credential/v1.0.0",
    title: "KYA-OS Agent Deployment Credential",
  },
  {
    file: "workload/credential-form/v1.0.0.json",
    id: "https://schema.kya-os.org/v1/protocol/workload/credential-form/v1.0.0",
    title: "KYA-OS Workload Credential Form",
  },
];

function loadSchema(rel: string): Record<string, unknown> {
  const path = join(schemasDir, rel);
  expect(existsSync(path), `schema file is missing: ${rel}`).toBe(true);
  return JSON.parse(readFileSync(path, "utf8"));
}

describe("published protocol schemas", () => {
  it.each(EXPECTED)("$file declares draft 2020-12", ({ file }) => {
    const schema = loadSchema(file);
    expect(schema.$schema).toBe("https://json-schema.org/draft/2020-12/schema");
  });

  it.each(EXPECTED)(
    "$file carries its canonical $id and title",
    ({ file, id, title }) => {
      const schema = loadSchema(file);
      expect(schema.$id).toBe(id);
      expect(schema.title).toBe(title);
    },
  );

  it.each(EXPECTED)(
    "$file compiles under the 2020-12 validator",
    ({ file }) => {
      const schema = loadSchema(file);
      const ajv = new Ajv2020({ strict: false, allErrors: true });
      addFormats(ajv);
      // Compiling proves the schema is well-formed and all internal $refs resolve.
      expect(() => ajv.compile(schema)).not.toThrow();
    },
  );

  it("carries no retired protocol naming in any published schema", () => {
    for (const { file } of EXPECTED) {
      const raw = readFileSync(join(schemasDir, file), "utf8");
      expect(raw, `${file} contains retired naming`).not.toMatch(
        /mcp[-_ ]?i\b/i,
      );
    }
  });
});

/**
 * The JSON-LD `@context` document for delegation credentials. It is NOT a JSON
 * Schema (no `$id`/`$schema`), so it is excluded from EXPECTED and from the
 * donation drift gate. Validate it explicitly here so it cannot be deleted,
 * corrupted, or rendered invalid JSON without failing CI — this is the coverage
 * the drift gate's skip comment relies on.
 */
describe("delegation JSON-LD @context", () => {
  const CONTEXT_FILE = "delegation/context/v1.0.0.json";
  // Terms delegation credentials map through this context; a rename/drop here
  // would silently break credential expansion, so pin the core set.
  const REQUIRED_TERMS = [
    "DelegationCredential",
    "issuerDid",
    "subjectDid",
    "userDid",
    "scopes",
    "audience",
    "notBefore",
    "notAfter",
  ];

  it("exists and parses as valid JSON", () => {
    expect(() => loadSchema(CONTEXT_FILE)).not.toThrow();
  });

  it("declares a JSON-LD 1.1 context with the kya-os delegation vocab", () => {
    const doc = loadSchema(CONTEXT_FILE) as {
      "@context"?: Record<string, unknown>;
    };
    const ctx = doc["@context"];
    expect(ctx, "@context object is required").toBeTypeOf("object");
    expect(ctx?.["@version"]).toBe(1.1);
    expect(ctx?.["@vocab"]).toBe("https://schema.kya-os.org/ns/delegation#");
  });

  it("defines the core delegation terms", () => {
    const ctx = (
      loadSchema(CONTEXT_FILE) as { "@context": Record<string, unknown> }
    )["@context"];
    for (const term of REQUIRED_TERMS) {
      expect(ctx, `context is missing term '${term}'`).toHaveProperty(term);
    }
  });

  it("carries no retired protocol naming", () => {
    const raw = readFileSync(join(schemasDir, CONTEXT_FILE), "utf8");
    expect(raw).not.toMatch(/mcp[-_ ]?i\b/i);
  });
});

/**
 * The JSON-LD `@context` document for KYC and KYB attestation credentials,
 * `https://kya-os.org/ns/attestation/v1` (SPEC-ENTITY-CARD §4.1.2, §14.3). Like
 * the delegation context it is not a JSON Schema, so the drift gate skips it
 * and this suite holds it to the document §14.3 states: its terms are
 * protected, so a context listed after it cannot give one another meaning, and
 * each maps to one IRI under the context's URL.
 */
describe("attestation JSON-LD @context", () => {
  const CONTEXT_FILE = "attestation/context/v1.0.0.json";
  const NAMESPACE = "https://kya-os.org/ns/attestation/v1";

  it("is the document SPEC-ENTITY-CARD §14.3 states, term for term", () => {
    expect(loadSchema(CONTEXT_FILE)).toEqual({
      "@context": {
        "@version": 1.1,
        "@protected": true,
        KYCCredential: `${NAMESPACE}#KYCCredential`,
        KYBCredential: `${NAMESPACE}#KYBCredential`,
        verificationLevel: `${NAMESPACE}#verificationLevel`,
        provider: `${NAMESPACE}#provider`,
      },
    });
  });

  it("carries no retired protocol naming", () => {
    const raw = readFileSync(join(schemasDir, CONTEXT_FILE), "utf8");
    expect(raw).not.toMatch(/mcp[-_ ]?i\b/i);
  });
});

/**
 * The JSON-LD `@context` document for capability credentials,
 * `https://kya-os.org/ns/capability/v1` (SPEC-ENTITY-CARD §9.2, §14.3). A
 * `CapabilityAttestationCredential` lists it right after its base context. Like
 * the other contexts it is not a JSON Schema, so the drift gate skips it and
 * this suite holds it to the document §14.3 states: its terms are protected,
 * so a context listed after it cannot give one another meaning, and each maps
 * to one IRI under the context's URL.
 */
describe("capability JSON-LD @context", () => {
  const CONTEXT_FILE = "capability/context/v1.0.0.json";
  const NAMESPACE = "https://kya-os.org/ns/capability/v1";

  it("is the document SPEC-ENTITY-CARD §14.3 states, term for term", () => {
    expect(loadSchema(CONTEXT_FILE)).toEqual({
      "@context": {
        "@version": 1.1,
        "@protected": true,
        CapabilityAttestationCredential: `${NAMESPACE}#CapabilityAttestationCredential`,
        capability: `${NAMESPACE}#capability`,
      },
    });
  });

  it("carries no retired protocol naming", () => {
    const raw = readFileSync(join(schemasDir, CONTEXT_FILE), "utf8");
    expect(raw).not.toMatch(/mcp[-_ ]?i\b/i);
  });
});

/**
 * The JSON-LD `@context` document for agent deployment credentials,
 * `https://kya-os.org/ns/workload/v1`. Like the other contexts it is not a JSON
 * Schema, so the drift gate skips it and this suite holds it: its terms are
 * protected, each maps to one IRI under the context's URL, and they are the
 * terms the credential's schema names beyond the Verifiable Credentials 2.0
 * vocabulary, which gives `credentialStatus` and the members of a status entry.
 */
describe("workload JSON-LD @context", () => {
  const CONTEXT_FILE = "workload/context/v1.0.0.json";
  const CREDENTIAL_FILE = "workload/agent-deployment-credential/v1.0.0.json";
  const NAMESPACE = "https://kya-os.org/ns/workload/v1";

  it("states the terms of an agent deployment credential, term for term", () => {
    expect(loadSchema(CONTEXT_FILE)).toEqual({
      "@context": {
        "@version": 1.1,
        "@protected": true,
        AgentDeploymentCredential: `${NAMESPACE}#AgentDeploymentCredential`,
        workload: `${NAMESPACE}#workload`,
        spiffeId: `${NAMESPACE}#spiffeId`,
        registration: `${NAMESPACE}#registration`,
        status: `${NAMESPACE}#status`,
      },
    });
  });

  it("is the context the credential's schema names, with a term for each member the schema adds", () => {
    const schema = loadSchema(CREDENTIAL_FILE) as {
      properties: {
        "@context": { prefixItems: Array<{ const: string }> };
        type: { prefixItems: Array<{ const: string }> };
        credentialSubject: {
          properties: Record<string, { properties?: Record<string, unknown> }>;
        };
      };
    };
    const { "@context": contexts, type, credentialSubject } = schema.properties;
    expect(contexts.prefixItems[1]?.const).toBe(NAMESPACE);

    const { id: _id, ...added } = credentialSubject.properties;
    const named = [
      type.prefixItems[1]?.const,
      ...Object.keys(added),
      ...Object.values(added).flatMap((member) => Object.keys(member.properties ?? {})),
    ];
    const { "@version": _version, "@protected": _protected, ...terms } = (
      loadSchema(CONTEXT_FILE) as { "@context": Record<string, unknown> }
    )["@context"];
    expect(Object.keys(terms).sort()).toEqual([...named].sort());
  });

  it("carries no retired protocol naming", () => {
    const raw = readFileSync(join(schemasDir, CONTEXT_FILE), "utf8");
    expect(raw).not.toMatch(/mcp[-_ ]?i\b/i);
  });
});

export type JavaRuntimeImageStatus = "validated" | "unavailable";
export type JavaRuntimeSupport = "lts" | "legacy" | "non-lts";

export type JavaRuntimeCatalogEntry = {
  majorVersion: number;
  imageTag: string;
  image: string | null;
  imageStatus: JavaRuntimeImageStatus;
  support: JavaRuntimeSupport;
  manifestArchitectures: readonly string[];
  smokeTestedArchitectures: readonly string[];
  javaVersionOutput: string | null;
  validatedAt: string;
  provisioningEnabled: false;
  provisioningBlocker: string;
};

const validationDate = "2026-12-30";
const yolks = "ghcr.io/pterodactyl/yolks";

export const javaRuntimeCatalog: readonly JavaRuntimeCatalogEntry[] = [
  {
    majorVersion: 16,
    imageTag: `${yolks}:java_16`,
    image: `${yolks}@sha256:57b3c873315d795172331e7e5e47653d5bf77fb39124fb759c1b5c15ec46e01f`,
    imageStatus: "validated",
    support: "legacy",
    manifestArchitectures: ["amd64", "arm64"],
    smokeTestedArchitectures: ["amd64"],
    javaVersionOutput: 'openjdk version "16.0.2" 2021-07-20',
    validatedAt: validationDate,
    provisioningEnabled: false,
    provisioningBlocker: "Minecraft software and version compatibility has not been validated.",
  },
  {
    majorVersion: 17,
    imageTag: `${yolks}:java_17`,
    image: `${yolks}@sha256:6672a2161bb976328ab4073a7aa848dc89ac0c2dd125c5e1e17c493f8a63a75f`,
    imageStatus: "validated",
    support: "lts",
    manifestArchitectures: ["amd64", "arm64"],
    smokeTestedArchitectures: ["amd64"],
    javaVersionOutput: 'openjdk version "17.0.21.1" 2026-11-17',
    validatedAt: validationDate,
    provisioningEnabled: false,
    provisioningBlocker: "Minecraft software and version compatibility has not been validated.",
  },
  {
    majorVersion: 21,
    imageTag: `${yolks}:java_21`,
    image: `${yolks}@sha256:9b06574d0d307b4fa40ac4b713445c187c67ab70359054478241b01b312bfea6`,
    imageStatus: "validated",
    support: "lts",
    manifestArchitectures: ["amd64", "arm64"],
    smokeTestedArchitectures: ["amd64"],
    javaVersionOutput: 'openjdk version "21.0.13.1" 2026-11-17 LTS',
    validatedAt: validationDate,
    provisioningEnabled: false,
    provisioningBlocker: "Minecraft software and version compatibility has not been validated.",
  },
  {
    majorVersion: 22,
    imageTag: `${yolks}:java_22`,
    image: `${yolks}@sha256:2ad0687b82ac5decc3cd94cbe606d57d3a169c962ccb1c278c4c17740b539c1f`,
    imageStatus: "validated",
    support: "legacy",
    manifestArchitectures: ["amd64", "arm64"],
    smokeTestedArchitectures: ["amd64"],
    javaVersionOutput: 'openjdk version "22.0.2" 2024-07-16',
    validatedAt: validationDate,
    provisioningEnabled: false,
    provisioningBlocker: "Minecraft software and version compatibility has not been validated.",
  },
  {
    majorVersion: 25,
    imageTag: `${yolks}:java_25`,
    image: `${yolks}@sha256:39e53dda41499311e04c16c7813d846f3162f82966ac3248b4cd413a924cccc2`,
    imageStatus: "validated",
    support: "lts",
    manifestArchitectures: ["amd64", "arm64"],
    smokeTestedArchitectures: ["amd64"],
    javaVersionOutput: 'openjdk version "25.0.5.1" 2026-11-17 LTS',
    validatedAt: validationDate,
    provisioningEnabled: false,
    provisioningBlocker: "Minecraft software and version compatibility has not been validated.",
  },
  {
    majorVersion: 26,
    imageTag: `${yolks}:java_26`,
    image: null,
    imageStatus: "unavailable",
    support: "non-lts",
    manifestArchitectures: [],
    smokeTestedArchitectures: [],
    javaVersionOutput: null,
    validatedAt: validationDate,
    provisioningEnabled: false,
    provisioningBlocker: "The upstream Java 26 image tag was not found.",
  },
];

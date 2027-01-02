# Java Runtime Catalog

The backend exposes the runtime validation record at `GET /api/catalog/java-runtimes`. The returned records are informational: no runtime is enabled for server provisioning until compatibility is verified against the selected Minecraft software and server version.

On 2026-12-30, the upstream Pterodactyl Yolks tags below were inspected in GHCR. Their image indexes include `linux/amd64` and `linux/arm64`. Each available image was started on an AMD64 Docker host with networking disabled, a read-only root filesystem, a temporary `/tmp`, and constrained CPU, memory, process, and capability settings. The command ran `java -version` successfully.

| Java | Image | Image index digest | Runtime result | Support |
| --- | --- | --- | --- | --- |
| 16 | `ghcr.io/pterodactyl/yolks:java_16` | `sha256:57b3c873315d795172331e7e5e47653d5bf77fb39124fb759c1b5c15ec46e01f` | OpenJDK 16.0.2 | Legacy, non-LTS |
| 17 | `ghcr.io/pterodactyl/yolks:java_17` | `sha256:6672a2161bb976328ab4073a7aa848dc89ac0c2dd125c5e1e17c493f8a63a75f` | OpenJDK 17.0.21.1 | LTS |
| 21 | `ghcr.io/pterodactyl/yolks:java_21` | `sha256:9b06574d0d307b4fa40ac4b713445c187c67ab70359054478241b01b312bfea6` | OpenJDK 21.0.13.1 | LTS |
| 22 | `ghcr.io/pterodactyl/yolks:java_22` | `sha256:2ad0687b82ac5decc3cd94cbe606d57d3a169c962ccb1c278c4c17740b539c1f` | OpenJDK 22.0.2 | Legacy, non-LTS |
| 25 | `ghcr.io/pterodactyl/yolks:java_25` | `sha256:39e53dda41499311e04c16c7813d846f3162f82966ac3248b4cd413a924cccc2` | OpenJDK 25.0.5.1 | LTS |
| 26 | `ghcr.io/pterodactyl/yolks:java_26` | Not found | Not available | Non-LTS |

The Java 26 manifest lookup returned `not found`; it is unavailable and must not be used. Although the available image manifests advertise ARM64, runtime startup was not tested on ARM64. The catalog records this distinction and does not claim an ARM64 smoke test.

Paper, Purpur, Spigot, and Vanilla server-version compatibility has not yet been validated. The catalog therefore keeps `provisioningEnabled` false for every runtime. Bedrock Dedicated Server does not use a Java runtime. Do not treat image startup as proof that a particular server jar is compatible.

Image references are pinned to the observed GHCR image-index digest in the API catalog. Upstream images remain governed by their own licensing and maintenance policies; Nexora does not redistribute their layers.

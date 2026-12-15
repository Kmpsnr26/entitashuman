import { config } from "./config.mjs";
import { ensureBridgeToken } from "./pairing.mjs";

const token = await ensureBridgeToken(config.bridgeTokenFile);
console.log("HumanALE Face pairing token (simpan secara rahasia):");
console.log(token);
console.log("Masukkan token ini ke pengaturan koneksi Face. Jangan bagikan atau unggah token.");

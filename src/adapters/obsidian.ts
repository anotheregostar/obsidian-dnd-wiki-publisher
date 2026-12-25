import { TFile, type Vault } from 'obsidian';
import { fail, safePath, type VaultReader } from '../core/model.js';
export class ObsidianVaultReader implements VaultReader {
 constructor(readonly vault:Vault){}
 async list(){return this.vault.getFiles().map(f=>f.path).sort();}
 async read(path:string){safePath(path);const file=this.vault.getAbstractFileByPath(path);if(!(file instanceof TFile))fail('NOTE_NOT_FOUND');return new Uint8Array(await this.vault.readBinary(file));}
}


import { Plugin, PluginSettingTab, Setting, Notice, FileSystemAdapter } from 'obsidian';
import path from 'node:path';
import { inventoryCounts,loadInventory } from './core/inventory.js';
import { build } from './core/build.js';
import { ExportError, type Audience } from './core/model.js';
import { ObsidianVaultReader } from './adapters/obsidian.js';
import { validateDestination, writeFresh } from './adapters/filesystem.js';
export default class DndWikiPublisher extends Plugin {
 settings={outputRoot:'',assetRoot:'z-Assets'};
 async onload(){
  this.settings={...this.settings,...await this.loadData()};
  this.addSettingTab(new PublisherSettings(this));
  this.addCommand({id:'inspect-campaign-inventory',name:'Review Active Campaign Inventory',callback:()=>void this.campaignPreview(true)});
  this.addCommand({id:'preview-active-campaign',name:'Preview Active Campaign (private DM)',callback:()=>void this.campaignPreview(false)});
  this.addCommand({id:'validate-wiki-export',name:'Validate Wiki Export (active note, players)',callback:()=>void this.exportActive('players',true)});
  for(const audience of ['players','dm'] as const)this.addCommand({id:'export-'+audience,name:'Export Active Note ('+audience+')',callback:()=>void this.exportActive(audience,false)});
 }
 async campaignPreview(inventoryOnly:boolean){
  try{
   const file=this.app.workspace.getActiveFile();
   const campaign=file?.path.startsWith('1-Campaigns/')?file.path.split('/')[1]:undefined;
   if(!campaign||!file||file.path.split('/').length<3){new Notice('Open a note inside a campaign folder first.');return;}
   const vault=new ObsidianVaultReader(this.app.vault);
   if(inventoryOnly){const report=await loadInventory(vault,await vault.list(),[campaign]);const c=inventoryCounts(report.entries)[campaign];new Notice(campaign+': '+c.page+' possible wiki pages, '+c.support+' supporting notes, '+c.review+' need review. No publication.');return;}
   const adapter=this.app.vault.adapter;
   if(!(adapter instanceof FileSystemAdapter)||!this.settings.outputRoot){new Notice('Choose a local output directory outside the vault first.');return;}
   const dest=path.join(this.settings.outputRoot,'dm-campaign-preview-'+Date.now());
   await validateDestination(adapter.getBasePath(),dest);
   const result=await build(vault,{audience:'dm',notes:[],campaigns:[campaign],campaignPreview:true,assetRoots:this.settings.assetRoot?[this.settings.assetRoot]:[]});
   await writeFresh(adapter.getBasePath(),dest,result.files);
   new Notice(result.preview!.rendered+' rendered, '+result.preview!.blocked+' blocked, '+result.preview!.unsupported+' awaiting renderer. Private local preview only.');
  }catch(e){new Notice(e instanceof ExportError?e.code:'BUILD_FAILED');}
 }
 async exportActive(audience:Audience,validate:boolean){
  try{
   const file=this.app.workspace.getActiveFile();if(!file){new Notice('Open a campaign note first.');return;}
   const adapter=this.app.vault.adapter;if(!(adapter instanceof FileSystemAdapter)){new Notice('Local desktop export is required.');return;}
   if(!validate&&!this.settings.outputRoot){new Notice('Choose an output directory in publisher settings.');return;}
   const dest=path.join(this.settings.outputRoot,audience+'-'+Date.now());
   if(!validate)await validateDestination(adapter.getBasePath(),dest);
   const result=await build(new ObsidianVaultReader(this.app.vault),{audience,notes:[file.path],assetRoots:this.settings.assetRoot?[this.settings.assetRoot]:[]});
   if(!validate)await writeFresh(adapter.getBasePath(),dest,result.files);
   new Notice(result.pages+' page(s); '+[...new Set(result.diagnostics.map(d=>d.code))].join(', ')+'. Local only.');
  }catch(e){new Notice(e instanceof ExportError?e.code:'BUILD_FAILED');}
 }
}
class PublisherSettings extends PluginSettingTab {
 constructor(readonly publisher:DndWikiPublisher){super(publisher.app,publisher);}
 display(){this.containerEl.empty();new Setting(this.containerEl).setName('Asset folder').setDesc('Vault-relative folder; limits image resolution. Default matches the inspected campaign asset library.').addText(text=>text.setValue(this.publisher.settings.assetRoot).onChange(async value=>{this.publisher.settings.assetRoot=value;await this.publisher.saveData(this.publisher.settings);}));new Setting(this.containerEl).setName('Local output root').setDesc('Outside the vault. Each export uses a new audience-specific directory. Publishing is disabled.').addText(text=>text.setValue(this.publisher.settings.outputRoot).onChange(async value=>{this.publisher.settings.outputRoot=value;await this.publisher.saveData(this.publisher.settings);}));}
}


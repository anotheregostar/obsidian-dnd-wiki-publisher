import { npcTimeline } from '../core/timeline.js';
import { renderCarousel } from '../ui/carousel.js';
import { array, record, type ProjectedNote, type Metadata } from '../core/model.js';
export interface NpcContext {
  value(v:unknown):Promise<string>;
  image(v:unknown):Promise<string>;
  notes: ProjectedNote[];
  dateLink?(target: ProjectedNote, label: string): string;
  diagnostic(code:string):void;
  nativeInfobox?:boolean;
}
export async function renderNpc(note:ProjectedNote,c:NpcContext):Promise<string> {
  const d=note.data;
  const field=async(label:string,key:string,obj:Metadata=d) => obj[key] == null ? '' : '<div><strong>'+label+':</strong> '+await c.value(obj[key])+'</div>';
  const section=(title:string,html:string,color='plain-dark-blue')=>html?'<section class="callout" data-callout="'+color+'"><h2>'+title+'</h2>'+html+'</section>':'';
  const values=async(items:[string,string][],obj:Metadata=d) => (await Promise.all(items.map(([l,k])=>field(l,k,obj)))).join('');
  let html='<aside class="infobox">'+await renderCarousel(note,c);
  html+='<h2>NPC Details</h2>'+await values([['Race','race'],['Class','class'],['Age','age'],['Gender','gender'],['Status','status'],['Alignment','alignment'],['Titles','titles'],['Affiliations','affiliations'],['Description','description_summary']]);
  html+='<h3>Related Notes</h3>'+await values([['Quests','related_quests'],['Locations','related_locations'],['Items','related_items'],['Events','related_events'],['Factions','related_factions']])+'</aside>';
  html+=section('Summary',await c.value(d.summary));
  html+=section('Physical Description',await values([['Appearance','description_appearance'],['Notable Features','description_features']]),'plain-cyan');
  html+=section('Personality',await values([['Personality Overview','personality_overview'],['Key Traits','key_traits'],['Motivations','motivations']]));
  if(d.quotes)html+='<blockquote>'+await c.value(d.quotes)+'</blockquote>';
  html+=section('Current Status',await values([['Location','last_known_location_description'],['State','last_state'],['Attitude Towards Players','attitude_towards_players'],['Latest Interaction','latest_interaction']]),'plain-green');
  const rows=npcTimeline(note,c.notes);
  let table='';
  for(const row of rows) {
    const date=row.dateTarget && c.dateLink ? c.dateLink(row.dateTarget,row.formattedDate) : row.formattedDate;
    table+='<tr><td>'+await c.value('[['+row.page.path+']]')+'</td><td>'+await c.value(row.chapter??'—')+'</td><td>'+date+'</td><td>'+await c.value(row.activity)+'</td></tr>';
  }
  if(table)html+=section('Timeline Summary','<table><thead><tr><th>Event or Quest</th><th>Chapter</th><th>Date</th><th>Role</th></tr></thead><tbody>'+table+'</tbody></table>');
  let events='';
  if(record(d.npc_events))for(const [key,v] of Object.entries(d.npc_events)){
    if(!record(v))continue;
    events+='<section><h3>'+await c.value(key)+'</h3>'+await values([['Summary of Interaction','summary'],['Locations','locations'],['Characters Involved','characters'],['Outcome, Decisions & Consequences','outcome'],['Relationship Changes','relationship_changes']],v)+'</section>';
  }
  html+=section('Events &amp; Interactions',events);
  let relationships='';
  if(record(d.npc_relationships))for(const [key,v] of Object.entries(d.npc_relationships)){
    if(!record(v))continue;
    relationships+='<section><h3>'+await c.value(key)+'</h3>'+await values([['Relationship','relationship'],['Status','status'],['Notable Interactions','interactions'],['Notes','notes']],v)+'</section>';
  }
  html+=section('Relationships',relationships);
  if(record(d.abilities_items)) {
    const a=d.abilities_items; const inv=record(a.inventory_assets)?a.inventory_assets:{};
    html+=section('Abilities &amp; Items',await field('Abilities & Skills','abilities_skills',a)+await values([['Possessions','possessions'],['Wealth','wealth'],['Properties','properties'],['Resources/Connections','resources_connections']],inv),'plain-cyan');
  }
  if(record(d.revealed_secrets))html+=section('Revealed Secrets &amp; Knowledge',await values([['Shared Personal Secrets','shared_personal'],['Revealed World Secrets','revealed_world']],d.revealed_secrets),'plain-yellow');
  // Source Body does not render plot_hooks; report instead of inventing a new section.
  if(record(d.revealed_secrets)&&array(d.revealed_secrets.plot_hooks).length)c.diagnostic('TEMPLATE_UNRENDERED_PLOT_HOOKS');
  return html;
}


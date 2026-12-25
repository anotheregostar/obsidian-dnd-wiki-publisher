export interface CoreRow {campaign:string;date:string;owner:string;field:string;kind:string;id:string;index:number;path:string;refs:string[];label:string;summary:string;record:Record<string,unknown>}
export interface CoreIndex {rows:CoreRow[];notes:{path:string;campaign:string;date:string;type:string}[];warnings:string[]}
export function buildIndex(notes:{path:string;frontmatter:Record<string,unknown>}[]):CoreIndex;
export function entriesFor(index:CoreIndex,options:{campaign:string;target:{path:string};resolve:(ref:string,sourcePath:string)=>{path:string}|undefined;uniqueName:(name:string,ref:string)=>boolean;fields?:string[];sort?:'asc'|'desc'}):CoreRow[];
export interface ItemCustodyModel {status:string;text:string;date?:string;holder?:string;lastConfirmedHolder?:string|null;evidence?:CoreRow[];uncertainMovements?:CoreRow[]}
export interface ItemStateModel {status:string;text?:string;date?:string;value?:string;evidence:CoreRow[];uncertain:CoreRow[]}
export function latestKnownHolder(rows:CoreRow[]):ItemCustodyModel;
export function itemActivityCategory(row:CoreRow):string|null;
export function itemActivityGroups(rows:CoreRow[]):{row:CoreRow;rows:CoreRow[];category:string;initialCustody?:CoreRow}[];
export function itemStateChangeModel(rows:CoreRow[]):{states:Record<string,ItemStateModel>;ignored:CoreRow[]};
export function questStatus(rows:CoreRow[]):{status:string;text:string;date?:string};
export function questObjectiveModel(rows:CoreRow[]):{checklist:{text:string;status:string}[];completedSteps:{text:unknown}[];openObjectives:{text:unknown}[];blockers:{text:unknown}[];warnings:string[]};
export function wikilinks(value:unknown):string[];
export function isItemCustodyMovement(record:unknown):boolean;

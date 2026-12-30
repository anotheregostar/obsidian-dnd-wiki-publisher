const campaign={type:3,name:'campaign',description:'Optional campaign filter (otherwise search all enabled campaigns)',required:false,choices:[{name:'Waterdeep',value:'Waterdeep'},{name:'Candlekeep',value:'Candlekeep'}]};
const share={type:5,name:'share',description:'Share the result with the channel (default: private)',required:false};
const str=(name,description,required=true)=>({type:3,name,description,required,max_length:400});
export const COMMANDS=[
 {name:'ask',description:'Ask a question about published campaign history',options:[str('question','Your campaign question'),campaign,share,{type:5,name:'ai',description:'Allow optional AI synthesis when enabled (otherwise use source excerpts)',required:false}]},
 {name:'who',description:'Look up a character, NPC or faction',options:[str('name','Name or recorded alias'),campaign,share]},
 {name:'quest',description:'Look up a quest and its recorded objective/status',options:[str('name','Quest name'),campaign,share]},
 {name:'recap',description:'Read the latest or a selected session summary',options:[str('date','Session date YYYY-MM-DD (optional)',false),campaign,share]},
 {name:'relationships',description:'Look up directed recorded relationships',options:[str('name','First entity'),str('target','Second entity (optional)',false),campaign,share]},
 {name:'search',description:'Search the published campaign records',options:[str('question','Keywords or question'),campaign,share]},
 {name:'view',description:'Show a published note renderer or list its available views',options:[str('name','Entity, dashboard, or last session'),str('renderer','Renderer name (omit to list available views)',false),campaign,share]},
 {name:'ob-status',description:'Show which wiki release Companion is using',options:[campaign,share]},
 {name:'ob-help',description:'See what Obelisk Companion can do and how to use it',options:[]}
].map(c=>({type:1,...c}));

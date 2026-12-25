declare const adapter:{
 isEntity(fm:Record<string,unknown>):boolean;
 RELATION_TYPES:Record<string,{label:string;color:string}>;
 buildRelations(records:{path:string;fm:Record<string,unknown>}[],resolve:(raw:string,from:string,campaign:string)=>string|null,options:Record<string,unknown>):{nodes:{id:string;name:string;type:string;personaNotes?:Array<string|{path:string}>}[];edges:Array<{source:string;target:string;type:string;status:string;description:string;notes:string;interactions:string[];date:string;origin:string;recordPath?:string;historical?:Array<{date:string;status:string;description:string}>}>};
};
export = adapter;

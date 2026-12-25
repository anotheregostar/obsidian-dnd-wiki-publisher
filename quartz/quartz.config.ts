import { QuartzConfig } from "./quartz/cfg"
import * as Plugin from "./quartz/plugins"
import rehypeRaw from "rehype-raw"
import { QuartzTransformerPlugin } from "./quartz/plugins/types"

// The .md files are exporter-generated JSON envelopes, never vault Markdown.
const PublisherInput: QuartzTransformerPlugin = () => ({
 name: "PublisherInput",
 markdownPlugins: () => [() => (tree, file) => {
  const input = JSON.parse(String(file.value))
  if (Object.keys(input).sort().join(",") !== "html,title" ||
      typeof input.title !== "string" || typeof input.html !== "string")
    throw new Error("INVALID_PUBLISHER_INPUT")
  file.data.frontmatter = {title: input.title}
  tree.children = [{type:"html",value:input.html}]
 }],
 htmlPlugins: () => [rehypeRaw],
})
const colors = {
 light:"#18191a",lightgray:"#393639",gray:"#848484",darkgray:"#ddd",dark:"#eee",
 secondary:"#b3d8ff",tertiary:"#80e9ff",highlight:"#344357",textHighlight:"#786a22",
}
const config: QuartzConfig = {
 configuration: {
  pageTitle:"DnD Wiki", enableSPA:false, enablePopovers:false, analytics:null,
  locale:"en-US",ignorePatterns:[],defaultDateType:"modified",
  theme:{fontOrigin:"local",cdnCaching:false,
   typography:{header:"system-ui",body:"system-ui",code:"monospace"},
   colors:{lightMode:colors,darkMode:colors}},
 },
 plugins:{
  transformers:[PublisherInput(),Plugin.CrawlLinks({markdownLinkResolution:"absolute",prettyLinks:false}),Plugin.Description()],
  filters:[],
  emitters:[Plugin.ComponentResources(),Plugin.ContentPage(),
   Plugin.ContentIndex({enableSiteMap:false,enableRSS:false}),Plugin.Assets()],
 },
}
export default config


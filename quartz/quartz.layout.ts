import { PageLayout, SharedLayout } from "./quartz/cfg"
import * as Component from "./quartz/components"
import PublisherHead from "./publisher/Head"
import Carousel from "./publisher/Carousel"
import Navigation from "./publisher/Navigation"
export const sharedPageComponents: SharedLayout = {
 head:PublisherHead(),header:[],afterBody:[Carousel()],footer:()=>null,
}
export const defaultContentPageLayout:PageLayout = {
 beforeBody:[Component.ArticleTitle()],
 left:[Component.PageTitle(),Component.Search(),Navigation()],
 right:[Component.Backlinks()],
}
export const defaultListPageLayout = defaultContentPageLayout




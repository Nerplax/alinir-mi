import { createContext } from 'react';
import type { Category, ProductRef } from '../../../shared/model';
import type { ModelPage } from '../../../shared/products';

export const ProductNavigation = createContext<{
  open: (item:ProductRef)=>void;
  browseCategory: (category:Category, sub:string)=>void;
  openShortlist: ()=>void;
  models: Map<string,ModelPage>;
}>({open:()=>{}, browseCategory:()=>{}, openShortlist:()=>{}, models:new Map()});

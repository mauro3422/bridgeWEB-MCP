import path from "node:path";
import {z} from "zod";
import type {BridgeToolModule} from "./tools/types.js";
import {FORM_V2_URI,FORM_V2_HTML} from "./app-forms-v2/resource.js";
export {FORM_V2_URI,FORM_V2_HTML};
export const FORM_V2_LIST="app_forms_v2_list",FORM_V2_OPEN="app_forms_v2_open",FORM_V2_READ="app_forms_v2_read",FORM_V2_RECEIVE="app_forms_v2_receive";
const idPattern="^[a-z][a-z0-9-]{0,39}$",id=z.string().regex(new RegExp(idPattern)),revPattern="^[a-f0-9]{64}$",uuidPattern="^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$";
const selection=z.object({appId:id,formId:id}).strict(),envelope=z.object({schema:z.literal("mauroprime-form-proposal-v1"),proposalId:z.string().regex(new RegExp(uuidPattern)),appId:id,formId:id,revision:z.string().regex(new RegExp(revPattern)),values:z.record(id,z.union([z.string().max(1200),z.number().finite().min(-1e9).max(1e9),z.boolean()])).refine(v=>Object.keys(v).length<=16),intent:z.literal("review-proposal"),writes:z.literal(false),traceId:z.string().min(6).max(128).optional()}).strict();
const filename=path.resolve(process.env.BRIDGE_FORM_REGISTRY_DB||path.join(process.cwd(),".mssr","runtime","app-form-registry.sqlite"));
type Registry={list():unknown;open(appId:string,formId:string):unknown;receive(raw:unknown):unknown};
async function registry():Promise<Registry>{const {createRegistry}=await import("./app-forms-v2/registry.js");return createRegistry(filename) as Registry}
export async function formV2List(raw:unknown){z.object({}).strict().parse(raw);return (await registry()).list()}
export async function formV2Open(raw:unknown){const p=selection.parse(raw);return (await registry()).open(p.appId,p.formId)}
export async function formV2Receive(raw:unknown){const {traceId,...p}=envelope.parse(raw);if(Buffer.byteLength(JSON.stringify(p))>32768)throw Error("Proposal size limit");return (await registry()).receive(p)}
const idSchema={type:"string",pattern:idPattern},selectionSchema={type:"object",additionalProperties:false,required:["appId","formId"],properties:{appId:idSchema,formId:idSchema}};
const receiveSchema={type:"object",additionalProperties:false,required:["schema","proposalId","appId","formId","revision","values","intent","writes"],properties:{schema:{const:"mauroprime-form-proposal-v1"},proposalId:{type:"string",pattern:uuidPattern},appId:idSchema,formId:idSchema,revision:{type:"string",pattern:revPattern},values:{type:"object",minProperties:1,maxProperties:16,propertyNames:{pattern:idPattern},additionalProperties:{anyOf:[{type:"string",maxLength:1200},{type:"number",minimum:-1e9,maximum:1e9},{type:"boolean"}]}},intent:{const:"review-proposal"},writes:{const:false},traceId:{type:"string",minLength:6,maxLength:128}}};
const readOnly={readOnlyHint:true,destructiveHint:false,openWorldHint:false};
export const dynamicFormToolModule:BridgeToolModule={name:"mcp-apps",tools:[
 {name:FORM_V2_LIST,description:"List available forms in the fixed trusted dynamic registry, including appId/formId and current revisions. No arbitrary paths or writes.",inputSchema:{type:"object",properties:{},additionalProperties:false},annotations:readOnly},
 {name:FORM_V2_OPEN,description:"Open one trusted catalog-defined form by appId and formId from app_forms_v2_list. Review and explicitly send a proposal to chat. No execution.",inputSchema:selectionSchema,annotations:readOnly,_meta:{ui:{resourceUri:FORM_V2_URI,visibility:["model"]}}},
 {name:FORM_V2_READ,description:"Read the current revision of a trusted form by identity. No writes. Missing or invalid registry fails closed.",inputSchema:selectionSchema,annotations:readOnly,_meta:{ui:{visibility:["model","app"]},"openai/widgetAccessible":true}},
 {name:FORM_V2_RECEIVE,description:"Register only an explicitly submitted user proposal from a dynamic form. Validate its current trusted definition and revision transactionally; deduplicate receipt metadata. Never authorize or execute actions.",inputSchema:receiveSchema,annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false},metadata:{role:"dedicated",family:"mcp-apps",lifecycle:"stable",mssrLifecycle:{effect:"persist",scale:"unknown"},usage:{prerequisites:["Receive only an explicit user proposal, preserving all fields, ID and revision. No execution authority."],preflightTools:["skill_bootstrap"]}}}
 ],handlers:{[FORM_V2_LIST]:formV2List,[FORM_V2_OPEN]:formV2Open,[FORM_V2_READ]:formV2Open,[FORM_V2_RECEIVE]:formV2Receive}};

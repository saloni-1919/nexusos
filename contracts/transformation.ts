import { z } from "zod";
import { aggregationSchema, dataSourceSchema } from "./bi";

export const transformationNodeTypeSchema = z.enum(["source", "filter", "select", "calculated", "aggregate", "join", "union", "output"]);
export const transformationNodeSchema = z.object({
  id: z.string().min(1),
  type: transformationNodeTypeSchema,
  position: z.object({ x: z.number(), y: z.number() }),
  config: z.record(z.string(), z.unknown()).default({}),
});
export const transformationEdgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  sourceHandle: z.string().optional(),
  targetHandle: z.string().optional(),
});
export const pipelineDefinitionSchema = z.object({
  nodes: z.array(transformationNodeSchema).max(100),
  edges: z.array(transformationEdgeSchema).max(200),
});

export type TransformationNodeType = z.infer<typeof transformationNodeTypeSchema>;
export type TransformationNode = z.infer<typeof transformationNodeSchema>;
export type TransformationEdge = z.infer<typeof transformationEdgeSchema>;
export type PipelineDefinition = z.infer<typeof pipelineDefinitionSchema>;
export { aggregationSchema, dataSourceSchema };

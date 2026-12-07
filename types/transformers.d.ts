declare module "@huggingface/transformers" {
  export interface PipelineProgress {
    status: string;
    progress: number;
  }

  export interface PipelineOptions {
    progress_callback?: (progress: PipelineProgress) => void;
  }

  export interface TextGenerationOutput {
    generated_text: string;
  }

  export interface Pipeline {
    (input: string, options?: {
      max_new_tokens?: number;
      temperature?: number;
      top_p?: number;
      repetition_penalty?: number;
      do_sample?: boolean;
    }, pipelineOptions?: { signal?: AbortSignal }): Promise<TextGenerationOutput[]>;
  }

  export interface Env {
    allowLocalModels: boolean;
    useBrowserCache: boolean;
  }

  export const env: Env;

  export function pipeline(task: string, modelId: string, options?: PipelineOptions): Promise<Pipeline>;
}
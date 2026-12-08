// Rachi-owned records use a dataset namespace that no regular company dataset can use.
// datasetKey accepts only letters, digits, underscores and hyphens, so this value cannot
// collide with the shared payroll dataset even if a caller accidentally reuses a table name.
const RACHI_DATASET_PREFIX='@rachi:';

export function rachiStorageDataset(dataset:string){
 return RACHI_DATASET_PREFIX+dataset;
}

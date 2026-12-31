import { MapPoint } from 'shared';

/** Desde dónde se buscan los antojos: siempre lo que queda alrededor de un punto. */
export interface Zone {
  readonly here: MapPoint;

  /** La dirección que escribió. Nulo si el punto lo dio el celular. */
  readonly name: string | null;
}

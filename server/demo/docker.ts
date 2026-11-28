/**
 * Demo mode's Docker client: lists the example lab from memory and never opens a socket or a
 * TCP connection. Honours `all`, like Docker: without it only running containers are listed.
 */
import { PassThrough } from 'node:stream';
import type Dockerode from 'dockerode';
import { demoContainers } from './containers.js';

export function demoDockerClient(containers: readonly Dockerode.ContainerInfo[] = demoContainers) {
  return {
    listContainers: async (opts?: { all?: boolean }) =>
      structuredClone(containers.filter((c) => opts?.all || c.State === 'running')),
    // An event stream that stays open and never sends anything: the lab does not change.
    getEvents: async () => new PassThrough(),
  } as unknown as Pick<Dockerode, 'listContainers' | 'getEvents'>;
}

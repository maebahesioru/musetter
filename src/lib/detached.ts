export const detached = (work: () => Promise<unknown>) => () => {
  void work();
};

export class ImageResources {
  private images = new Map<string, HTMLImageElement>();
  private used = new Set<string>();
  constructor(
    private readonly limit = 128,
    private readonly onLoad: () => void = () => {},
  ) {}
  /** Starts a new picture. Everything in it stays loaded, however much. */
  begin() {
    this.used.clear();
  }
  get(source: string) {
    this.used.add(source);
    const cached = this.images.get(source);
    if (cached) {
      this.images.delete(source);
      this.images.set(source, cached);
      return cached;
    }
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = this.onLoad;
    image.src = source;
    this.images.set(source, image);
    for (const [oldest, unused] of this.images) {
      if (this.images.size <= this.limit || this.used.has(oldest)) break;
      unused.src = "";
      this.images.delete(oldest);
    }
    return image;
  }
  dispose() {
    for (const image of this.images.values()) image.src = "";
    this.images.clear();
    this.used.clear();
  }
}

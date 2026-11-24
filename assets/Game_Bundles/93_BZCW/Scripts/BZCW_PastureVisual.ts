import { assetManager, builtinResMgr, Color, Material, MeshRenderer, Node, Texture2D, Vec3 } from 'cc';

const RAIL_MATERIAL = '232c5b06-f7b2-4a2b-a5d7-95a89cd0b062';
// Match the studded ice used by the Crystal biome.
const CRYSTAL_TEXTURE = '8d59c64e-c7a3-4ed5-90cb-7858d4d8a2b0@6c48a';

type Finish = 'wood' | 'stainedWood' | 'crystal';

const RAILS = {
    wood: new Color(195, 157, 116),
    stainedWood: new Color(151, 119, 90),
    crystal: new Color(177, 221, 250),
};
const POSTS = {
    wood: new Color(255, 255, 255),
    stainedWood: new Color(239, 190, 147),
    crystal: new Color(93, 151, 220),
};

export class BZCW_PastureVisual {
    private readonly baseScale = new Vec3(1, 1, 1);
    private readonly renderers: { renderer: MeshRenderer; sources: Material[] }[];
    private readonly materials = new Map<Material, Partial<Record<Finish, Material>>>();
    private finish: Finish | null = null;
    private crystalTexture: Texture2D | null = null;
    private loadingCrystal = false;
    private destroyed = false;

    constructor(private readonly root: Node | null) {
        if (root) this.baseScale.set(root.scale);
        this.renderers = (root?.getChildByName('S_langan')?.getComponentsInChildren(MeshRenderer) ?? [])
            .map(renderer => ({ renderer, sources: [...renderer.sharedMaterials] }));
    }

    apply(scale: number, crystal: boolean) {
        if (!this.root?.isValid || this.destroyed) return;
        const { x, y, z } = this.baseScale;
        // Both the fence mesh and its six collision boxes inherit the same footprint.
        this.root.setScale(x * scale, y, z * scale);
        const finish: Finish = crystal ? 'crystal' : scale > 1 ? 'stainedWood' : 'wood';
        if (this.finish === finish) return;
        this.finish = finish;
        if (crystal) this.loadCrystalTexture();
        for (const { renderer, sources } of this.renderers) {
            sources.forEach((source, index) => {
                if (source) renderer.setSharedMaterial(this.getMaterial(source, finish), index);
            });
        }
    }

    destroy() {
        this.destroyed = true;
        if (this.root?.isValid) this.root.setScale(this.baseScale);
        for (const { renderer, sources } of this.renderers) {
            if (renderer.isValid) renderer.sharedMaterials = sources;
        }
        for (const variants of this.materials.values()) {
            for (const material of Object.values(variants)) material?.destroy();
        }
        this.materials.clear();
        this.crystalTexture?.decRef();
        this.crystalTexture = null;
    }

    private getMaterial(source: Material, finish: Finish): Material {
        let variants = this.materials.get(source);
        if (!variants) {
            variants = {};
            this.materials.set(source, variants);
        }
        if (variants[finish]) return variants[finish]!;
        const material = new Material();
        material.copy(source);
        const rail = source.uuid === RAIL_MATERIAL;
        material.setProperty('mainColor', (rail ? RAILS : POSTS)[finish]);
        if (finish === 'crystal') {
            material.setProperty('mainTexture', this.crystalTexture ?? builtinResMgr.get<Texture2D>('white-texture'));
            material.setProperty('roughness', rail ? .27 : .22);
            material.setProperty('metallic', .16);
            material.setProperty('specularIntensity', .5);
            material.setProperty('emissive', new Color(12, 24, 36));
        }
        variants[finish] = material;
        return material;
    }

    private loadCrystalTexture() {
        if (this.crystalTexture || this.loadingCrystal) return;
        this.loadingCrystal = true;
        assetManager.loadAny<Texture2D>(CRYSTAL_TEXTURE, (error, texture) => {
            this.loadingCrystal = false;
            if (error || !texture || this.destroyed) return;
            texture.addRef();
            this.crystalTexture = texture;
            for (const variants of this.materials.values()) {
                variants.crystal?.setProperty('mainTexture', texture);
            }
        });
    }
}

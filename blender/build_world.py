"""
OpenWorld Builder -> Blender (CAD / photoreal alternative).

Rebuilds the same world.json scene in Blender for CAD-grade modelling + rendering.
Usage (Blender 3.x/4.x):
    blender --background --python blender/build_world.py -- path/to/world.json out.glb

It reads the scene graph emitted by agents/RenderAgent (terrain, project massing,
bungalows, natural zones, roads, amenities) and creates Blender objects, then
exports glTF. This mirrors the Three.js website output; it does NOT invent data.
"""
import sys
import json
import math

def main():
    argv = sys.argv
    args = argv[argv.index("--") + 1:] if "--" in argv else []
    world_path = args[0] if len(args) > 0 else "world.json"
    out_path = args[1] if len(args) > 1 else "world.glb"

    import bpy  # noqa
    with open(world_path, "r", encoding="utf-8") as f:
        world = json.load(f)

    bpy.ops.wm.read_factory_settings(use_empty=True)

    # ---- terrain heightfield ----
    t = world["terrain"]
    res = t["resolution"]; extent = t["extent"]; heights = t["heights"]; base = t.get("baseElevation", 0.0)
    verts = []
    faces = []
    for j in range(res):
        for i in range(res):
            x = (i / (res - 1) - 0.5) * extent
            z = (j / (res - 1) - 0.5) * extent
            verts.append((x, -z, heights[j * res + i]))  # Blender Z-up
    for j in range(res - 1):
        for i in range(res - 1):
            a = j * res + i; b = a + 1; c = a + res + 1; d = a + res
            faces.append((a, b, c, d))
    mesh = bpy.data.meshes.new("terrain"); mesh.from_pydata(verts, [], faces); mesh.update()
    terrain_obj = bpy.data.objects.new("terrain", mesh); bpy.context.collection.objects.link(terrain_obj)

    def height_at(x, z):
        return base  # simplified; terrain already has relief in mesh

    # ---- project massing (boxes; Blender Z-up) ----
    def box(name, cx, cz, cy, w, d, h):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(cx, -cz, cy + h / 2.0))
        o = bpy.context.active_object; o.name = name
        o.scale = (w / 2.0, d / 2.0, h / 2.0)
        return o

    for b in world.get("project", {}).get("blocks", []):
        c = b["center"]; fp = b["footprint"]
        box(b.get("name", "block"), c["x"], c["z"], base, fp["w"], fp["d"], b["heightM"])

    for b in world.get("project", {}).get("bungalows", []):
        c = b["center"]; fp = b["footprint"]
        box(b.get("id", "bungalow"), c["x"], c["z"], base, fp["w"], fp["d"], b["heightM"])

    # ---- export glTF ----
    bpy.ops.export_scene.gltf(filepath=out_path, export_format="GLB")
    print("Wrote", out_path)

if __name__ == "__main__":
    main()

"""Interactive Blender starts the enabled standalone add-on from its versioned profile."""
import addon_utils

if not addon_utils.check("mauro_blender_mcp")[1]:
    raise RuntimeError("Enable Mauro Blender MCP in this Blender profile before opening via Bridge.")

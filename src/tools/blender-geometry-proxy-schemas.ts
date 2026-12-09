// Generated from explicit standalone allowlist; regenerate via scripts/generate-blender-geometry-proxy.mjs.
import type { BridgeToolSchema } from './types.js';
export const blenderGeometrySchemas: BridgeToolSchema[] = [
  {
    "name": "blender_mesh_batch_diagnostic",
    "description": "Offline SHA-pinned batch diagnosis of raw meshes: local inclined sections, world-mm wall chord ROI sampling, non-adjacent BVH face candidates and localized short-chord evidence. Ambiguous sections are reported, never guessed. No exact thickness or self-intersection certification.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "expectedBlendFile",
        "expectedSourceSha256",
        "mmPerUnit",
        "warningMm",
        "meshes"
      ],
      "properties": {
        "expectedBlendFile": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "expectedSourceSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "mmPerUnit": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "timeoutMs": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 600000,
          "default": 120000
        },
        "warningMm": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "detailLimit": {
          "type": "integer",
          "minimum": 0,
          "maximum": 100,
          "default": 8
        },
        "meshes": {
          "type": "array",
          "minItems": 1,
          "maxItems": 24,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "meshName"
            ],
            "properties": {
              "meshName": {
                "type": "string",
                "minLength": 1,
                "maxLength": 180
              },
              "regions": {
                "type": "array",
                "items": {
                  "type": "object",
                  "additionalProperties": false,
                  "required": [
                    "id",
                    "minMm",
                    "maxMm"
                  ],
                  "properties": {
                    "id": {
                      "type": "string",
                      "minLength": 1,
                      "maxLength": 180
                    },
                    "minMm": {
                      "type": "array",
                      "items": {
                        "type": "number"
                      },
                      "minItems": 3,
                      "maxItems": 3
                    },
                    "maxMm": {
                      "type": "array",
                      "items": {
                        "type": "number"
                      },
                      "minItems": 3,
                      "maxItems": 3
                    }
                  }
                },
                "minItems": 1,
                "maxItems": 24
              },
              "sections": {
                "type": "array",
                "maxItems": 16,
                "items": {
                  "type": "object",
                  "additionalProperties": false,
                  "required": [
                    "originLocalMm",
                    "normalLocal",
                    "xDirectionLocal"
                  ],
                  "properties": {
                    "originLocalMm": {
                      "type": "array",
                      "items": {
                        "type": "number"
                      },
                      "minItems": 3,
                      "maxItems": 3
                    },
                    "normalLocal": {
                      "type": "array",
                      "items": {
                        "type": "number"
                      },
                      "minItems": 3,
                      "maxItems": 3
                    },
                    "xDirectionLocal": {
                      "type": "array",
                      "items": {
                        "type": "number"
                      },
                      "minItems": 3,
                      "maxItems": 3
                    }
                  }
                }
              }
            }
          }
        }
      }
    },
    "annotations": {
      "readOnlyHint": true,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_mesh_profile_loft_candidate",
    "description": "Create a separate editable closed solid or hollow ring loft in a NEW offline SHA-pinned .blend. Explicit indexed corresponding profiles for noncoplanar bands, constrained triangulation for unequal nested coplanar rings, material assignment per band and optional obstacle travel checks. Reject invalid topology and surface crossings; cold-reopen inventory, source untouched. No live mutation or promotion.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "expectedBlendFile",
        "expectedSourceSha256",
        "meshName",
        "mmPerUnit",
        "originLocalMm",
        "normalLocal",
        "xDirectionLocal",
        "outputBlendFile",
        "newMeshName",
        "rings"
      ],
      "properties": {
        "expectedBlendFile": {
          "type": "string",
          "minLength": 1
        },
        "expectedSourceSha256": {
          "type": "string",
          "pattern": "^[0-9a-f]{64}$"
        },
        "meshName": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "mmPerUnit": {
          "type": "number",
          "minimum": 0.000001,
          "maximum": 1000000000
        },
        "originLocalMm": {
          "type": "array",
          "items": {
            "type": "number",
            "minimum": -1000000,
            "maximum": 1000000
          },
          "minItems": 3,
          "maxItems": 3
        },
        "normalLocal": {
          "type": "array",
          "items": {
            "type": "number",
            "minimum": -1000000,
            "maximum": 1000000
          },
          "minItems": 3,
          "maxItems": 3
        },
        "xDirectionLocal": {
          "type": "array",
          "items": {
            "type": "number",
            "minimum": -1000000,
            "maximum": 1000000
          },
          "minItems": 3,
          "maxItems": 3
        },
        "timeoutMs": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 120000,
          "default": 60000
        },
        "outputBlendFile": {
          "type": "string",
          "minLength": 1
        },
        "newMeshName": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "rings": {
          "type": "array",
          "minItems": 2,
          "maxItems": 64,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "heightMm",
              "pointsMm"
            ],
            "properties": {
              "heightMm": {
                "type": "number",
                "minimum": -1000000,
                "maximum": 1000000
              },
              "pointsMm": {
                "type": "array",
                "minItems": 3,
                "maxItems": 512,
                "items": {
                  "type": "array",
                  "minItems": 2,
                  "maxItems": 2,
                  "items": {
                    "type": "number",
                    "minimum": -1000000,
                    "maximum": 1000000
                  }
                }
              },
              "materialName": {
                "type": "string",
                "minLength": 1,
                "maxLength": 180
              }
            }
          }
        },
        "closure": {
          "type": "string",
          "enum": [
            "solid",
            "loop"
          ],
          "default": "solid"
        },
        "defaultMaterialName": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "startCapMaterialName": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "endCapMaterialName": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "obstacles": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1,
            "maxLength": 180
          },
          "maxItems": 32
        },
        "directionWorld": {
          "type": "array",
          "items": {
            "type": "number",
            "minimum": -1000000,
            "maximum": 1000000
          },
          "minItems": 3,
          "maxItems": 3
        },
        "offsetsMm": {
          "type": "array",
          "items": {
            "type": "number",
            "minimum": -1000000,
            "maximum": 1000000
          },
          "minItems": 1,
          "maxItems": 101
        }
      }
    },
    "annotations": {
      "readOnlyHint": false,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_mesh_wall_chord_audit",
    "description": "SHA-pinned offline sampled material chord audit of a closed oriented solid, including curved integrated shells without Solidify pairing. Casts first inward geometric-normal ray in explicit world mm, reports opposed/oblique/unresolved samples and area-weighted metrics by ROI, and emits optional JSON evidence. Never modifies Blender or certifies global minimum thickness/printability.",
    "inputSchema": {
      "type": "object",
      "required": [
        "expectedBlendFile",
        "expectedSourceSha256",
        "meshName",
        "mmPerWorldUnit",
        "warningMm"
      ],
      "additionalProperties": false,
      "properties": {
        "expectedBlendFile": {
          "type": "string"
        },
        "expectedSourceSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "meshName": {
          "type": "string"
        },
        "mmPerWorldUnit": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "warningMm": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "maxRayMm": {
          "type": "number",
          "exclusiveMinimum": 0,
          "default": 1000
        },
        "minOpposition": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1,
          "default": 0.5
        },
        "evaluateModifiers": {
          "type": "boolean",
          "default": true
        },
        "samplesPerTriangle": {
          "type": "integer",
          "enum": [
            1,
            4
          ],
          "default": 1
        },
        "maxSamples": {
          "type": "integer",
          "minimum": 1,
          "maximum": 2000000,
          "default": 500000
        },
        "regions": {
          "type": "array",
          "minItems": 1,
          "maxItems": 24,
          "items": {
            "type": "object",
            "required": [
              "id",
              "minMm",
              "maxMm"
            ],
            "additionalProperties": false,
            "properties": {
              "id": {
                "type": "string"
              },
              "minMm": {
                "type": "array",
                "items": {
                  "type": "number"
                },
                "minItems": 3,
                "maxItems": 3
              },
              "maxMm": {
                "type": "array",
                "items": {
                  "type": "number"
                },
                "minItems": 3,
                "maxItems": 3
              }
            }
          }
        },
        "detailLimit": {
          "type": "integer",
          "minimum": 0,
          "maximum": 100,
          "default": 12
        },
        "timeoutMs": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 600000,
          "default": 120000
        }
      }
    },
    "annotations": {
      "readOnlyHint": true,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_mesh_group_travel_audit",
    "description": "Offline sampled translation of multiple moving meshes against fixed obstacles, ignoring internal group pairs. Optional three-direction vertex parity in both directions detects sampled containment even without surface overlap; uncertain/boundary results are explicit. Rejects self-BVH candidates for containment. Not a continuous or exact collision certificate.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "expectedBlendFile",
        "expectedSourceSha256",
        "mmPerUnit",
        "movingMeshes",
        "obstacles",
        "directionWorld",
        "offsetsMm"
      ],
      "properties": {
        "expectedBlendFile": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "expectedSourceSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "mmPerUnit": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "timeoutMs": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 600000,
          "default": 120000
        },
        "movingMeshes": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1,
            "maxLength": 180
          },
          "maxItems": 64,
          "uniqueItems": true,
          "minItems": 1
        },
        "obstacles": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1,
            "maxLength": 180
          },
          "maxItems": 64,
          "uniqueItems": true,
          "minItems": 1
        },
        "directionWorld": {
          "type": "array",
          "items": {
            "type": "number"
          },
          "minItems": 3,
          "maxItems": 3
        },
        "offsetsMm": {
          "type": "array",
          "items": {
            "type": "number"
          },
          "minItems": 1,
          "maxItems": 101
        },
        "containment": {
          "type": "boolean",
          "default": false
        },
        "boundaryToleranceMm": {
          "type": "number",
          "exclusiveMinimum": 0,
          "default": 0.001
        },
        "includeClearPairs": {
          "type": "boolean",
          "default": false
        }
      }
    },
    "annotations": {
      "readOnlyHint": true,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_working_scene_gate",
    "description": "Mandatory offline delivery gate for an existing human-editable Blender workspace. Compare against the last trusted WORKING scene (not the accumulating QA file) and the accepted geometry candidate, all SHA-pinned. Exact scene/object/collection inventory, protected meshes/transforms/modifiers and shading attributes, smooth-area/custom-normal regression gates, references and effective visibility, viewport overlays, selection and disposable Edit Mesh round-trip. Refuse promotion on eligible=false; no saved scene edits, no GUI. Intentional structural changes require separately reviewed baseline/contract; do not self-certify an unknown delivery as its own baseline.",
    "inputSchema": {
      "type": "object",
      "required": [
        "baselineBlendFile",
        "baselineSha256",
        "baselineMeshName",
        "acceptedBlendFile",
        "acceptedSha256",
        "acceptedMeshName",
        "expectedBlendFile",
        "expectedSourceSha256",
        "workingMeshName"
      ],
      "additionalProperties": false,
      "properties": {
        "baselineBlendFile": {
          "type": "string",
          "description": "baselineBlendFile"
        },
        "baselineSha256": {
          "type": "string",
          "description": "baselineSha256"
        },
        "baselineMeshName": {
          "type": "string",
          "description": "baselineMeshName"
        },
        "acceptedBlendFile": {
          "type": "string",
          "description": "acceptedBlendFile"
        },
        "acceptedSha256": {
          "type": "string",
          "description": "acceptedSha256"
        },
        "acceptedMeshName": {
          "type": "string",
          "description": "acceptedMeshName"
        },
        "expectedBlendFile": {
          "type": "string",
          "description": "expectedBlendFile"
        },
        "expectedSourceSha256": {
          "type": "string",
          "description": "expectedSourceSha256"
        },
        "workingMeshName": {
          "type": "string",
          "description": "workingMeshName"
        },
        "additionalWorkingMeshNames": {
          "type": "array",
          "maxItems": 63,
          "uniqueItems": true,
          "items": {
            "type": "string"
          },
          "description": "Explicit extra edited mesh names, identical in baseline/accepted/delivery; protected objects remain exact."
        },
        "addedWorkingMeshNames": {
          "type": "array",
          "maxItems": 16,
          "uniqueItems": true,
          "items": {
            "type": "string"
          },
          "description": "Explicit new functional meshes in the active scene, absent in baseline, exact in QA/delivery; no new collections or other inventory changes."
        },
        "additionReason": {
          "type": "string",
          "minLength": 20,
          "maxLength": 1000,
          "description": "Required explicit structural change rationale when adding meshes."
        },
        "removedWorkingMeshNames": {
          "type": "array",
          "maxItems": 16,
          "uniqueItems": true,
          "items": {
            "type": "string"
          },
          "description": "Explicitly authorized isolated mesh removals; exact baseline identities absent from all accepted/delivery datablocks."
        },
        "removalReason": {
          "type": "string",
          "minLength": 20,
          "maxLength": 1000,
          "description": "Required explicit reason for removing independent meshes."
        },
        "shadingPolicy": {
          "oneOf": [
            {
              "type": "object",
              "properties": {
                "mode": {
                  "const": "preserve"
                }
              },
              "required": [
                "mode"
              ],
              "additionalProperties": false
            },
            {
              "type": "object",
              "properties": {
                "mode": {
                  "const": "reviewed-change"
                },
                "reason": {
                  "type": "string",
                  "minLength": 20,
                  "maxLength": 1000
                },
                "minSmoothAreaFraction": {
                  "type": "number",
                  "minimum": 0,
                  "maximum": 1
                },
                "expectedCustomNormals": {
                  "type": "boolean"
                }
              },
              "required": [
                "mode",
                "reason",
                "minSmoothAreaFraction",
                "expectedCustomNormals"
              ],
              "additionalProperties": false
            }
          ],
          "description": "Default preserves smooth surface area and custom normals, and exact accepted shading attributes. Explicit reviewed change requires reason and measurable target."
        },
        "timeoutMs": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 600000,
          "default": 180000
        }
      }
    },
    "annotations": {
      "readOnlyHint": true,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_mesh_adaptive_bevel_candidate",
    "description": "Offline new editable candidate: sequential local convex edge bevel zones with descending trial widths, explicit protected local-mm regions, topology/obstacle BVH and sampled wall-area/p05 regression gates. Rejected trials roll back; no publication if no zone passes. Nominal widths may be overlap-clamped. Not a physical minimum-wall certificate.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "expectedBlendFile",
        "expectedSourceSha256",
        "mmPerUnit",
        "meshName",
        "outputBlendFile",
        "warningMm",
        "zones"
      ],
      "properties": {
        "expectedBlendFile": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "expectedSourceSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "mmPerUnit": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "timeoutMs": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 600000,
          "default": 120000
        },
        "meshName": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "outputBlendFile": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "obstacles": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1,
            "maxLength": 180
          },
          "maxItems": 64,
          "uniqueItems": true
        },
        "warningMm": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "detailLimit": {
          "type": "integer",
          "minimum": 0,
          "maximum": 100,
          "default": 8
        },
        "zones": {
          "type": "array",
          "minItems": 1,
          "maxItems": 16,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "id",
              "minMm",
              "maxMm",
              "widthsMm"
            ],
            "properties": {
              "id": {
                "type": "string",
                "minLength": 1,
                "maxLength": 180
              },
              "minMm": {
                "type": "array",
                "items": {
                  "type": "number"
                },
                "minItems": 3,
                "maxItems": 3
              },
              "maxMm": {
                "type": "array",
                "items": {
                  "type": "number"
                },
                "minItems": 3,
                "maxItems": 3
              },
              "widthsMm": {
                "type": "array",
                "items": {
                  "type": "number",
                  "exclusiveMinimum": 0
                },
                "minItems": 1,
                "maxItems": 8
              },
              "segments": {
                "type": "integer",
                "minimum": 1,
                "maximum": 8,
                "default": 3
              },
              "minEdgeMm": {
                "type": "number",
                "exclusiveMinimum": 0,
                "default": 0.5
              },
              "minAngleDeg": {
                "type": "number",
                "minimum": 1,
                "maximum": 179,
                "default": 20
              }
            }
          }
        },
        "protectedRegions": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "id",
              "minMm",
              "maxMm"
            ],
            "properties": {
              "id": {
                "type": "string",
                "minLength": 1,
                "maxLength": 180
              },
              "minMm": {
                "type": "array",
                "items": {
                  "type": "number"
                },
                "minItems": 3,
                "maxItems": 3
              },
              "maxMm": {
                "type": "array",
                "items": {
                  "type": "number"
                },
                "minItems": 3,
                "maxItems": 3
              }
            }
          },
          "maxItems": 24
        },
        "allowedThinAreaIncreaseMm2": {
          "type": "number",
          "minimum": 0,
          "default": 0
        },
        "allowedP05DropMm": {
          "type": "number",
          "minimum": 0,
          "default": 0.05
        }
      }
    },
    "annotations": {
      "readOnlyHint": false,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_mesh_multi_recess_candidate",
    "description": "Offline localized reconstruction of one convex near-planar quad into a constrained triangulated patch with multiple disjoint convex blind recess profiles, preserving original perimeter and interpolating source UVs. Hole coordinates in face frame (first vertex origin, first edge X, outward normal cross X Y). Margin, topology and obstacle checks, cold reopen. Not an arbitrary perforated surface loft.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "expectedBlendFile",
        "expectedSourceSha256",
        "mmPerUnit",
        "meshName",
        "outputBlendFile",
        "faceId",
        "holesMm",
        "depthMm",
        "minMarginMm"
      ],
      "properties": {
        "expectedBlendFile": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "expectedSourceSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "mmPerUnit": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "timeoutMs": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 600000,
          "default": 120000
        },
        "meshName": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "outputBlendFile": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "obstacles": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1,
            "maxLength": 180
          },
          "maxItems": 64,
          "uniqueItems": true
        },
        "faceId": {
          "type": "integer",
          "minimum": 0
        },
        "holesMm": {
          "type": "array",
          "minItems": 1,
          "maxItems": 16,
          "items": {
            "type": "array",
            "minItems": 3,
            "maxItems": 128,
            "items": {
              "type": "array",
              "items": {
                "type": "number"
              },
              "minItems": 2,
              "maxItems": 2
            }
          }
        },
        "depthMm": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "minMarginMm": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "maxWarpMm": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 0.05,
          "default": 0.005
        },
        "recessMaterialIndex": {
          "type": "integer",
          "minimum": 0,
          "maximum": 255
        }
      }
    },
    "annotations": {
      "readOnlyHint": false,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_mesh_profile_section",
    "description": "Offline SHA-pinned arbitrary inclined raw local mesh section. Returns closed 2D loops, deterministic CCW orientation, bounded simplification, optional individual loop rank, signed miter offset (positive inward), measured minimum edge separation and configurable raw-contour clearance gate. Rejects ambiguous or self-intersecting contours; no live mutation.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "expectedBlendFile",
        "expectedSourceSha256",
        "meshName",
        "mmPerUnit",
        "originLocalMm",
        "normalLocal",
        "xDirectionLocal"
      ],
      "properties": {
        "expectedBlendFile": {
          "type": "string",
          "minLength": 1
        },
        "expectedSourceSha256": {
          "type": "string",
          "pattern": "^[0-9a-f]{64}$"
        },
        "meshName": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "mmPerUnit": {
          "type": "number",
          "minimum": 0.000001,
          "maximum": 1000000000
        },
        "originLocalMm": {
          "type": "array",
          "items": {
            "type": "number",
            "minimum": -1000000,
            "maximum": 1000000
          },
          "minItems": 3,
          "maxItems": 3
        },
        "normalLocal": {
          "type": "array",
          "items": {
            "type": "number",
            "minimum": -1000000,
            "maximum": 1000000
          },
          "minItems": 3,
          "maxItems": 3
        },
        "xDirectionLocal": {
          "type": "array",
          "items": {
            "type": "number",
            "minimum": -1000000,
            "maximum": 1000000
          },
          "minItems": 3,
          "maxItems": 3
        },
        "timeoutMs": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 120000,
          "default": 60000
        },
        "maxPoints": {
          "type": "integer",
          "minimum": 3,
          "maximum": 4096,
          "default": 2048
        },
        "simplifyToleranceMm": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000,
          "default": 0
        },
        "offsetMm": {
          "type": "number",
          "minimum": -1000000,
          "maximum": 1000000,
          "default": 0
        },
        "loopIndex": {
          "type": "integer",
          "minimum": 0,
          "maximum": 511,
          "description": "Optional zero-based loop rank by descending original absolute area"
        },
        "minRawGapMm": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000,
          "description": "Reject offsets whose measured original-edge clearance is below this value"
        }
      }
    },
    "annotations": {
      "readOnlyHint": true,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_mesh_fit_candidate",
    "description": "Create a NEW offline SHA-pinned .blend candidate: extend a vertex band preserving other coordinates (depth), split specified faces on a plane (split), cut rounded-rectangle recesses in distinct convex quads (recess or recess_batch), or create complementary rounded-rectangle tongue/pocket (joint or joint_batch). Create separate chamfered inserts from measured prismatic pocket floor profiles (insert_from_recess), optional recessed detail color. Transfer a shared smooth axial displacement field between opposite vertex bands (seam_transfer), without adding topology. Raw static local unshared meshes, unit object scale, UV supported with explicit new wall charts; other custom attributes rejected. Cold-reopen verification; no live change, save or promotion of source. Not printability/continuous sweep certification.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "expectedBlendFile",
        "expectedSourceSha256",
        "outputBlendFile",
        "meshName",
        "mmPerUnit",
        "axis",
        "mode"
      ],
      "properties": {
        "expectedBlendFile": {
          "type": "string",
          "minLength": 1
        },
        "meshName": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "mmPerUnit": {
          "type": "number",
          "minimum": 0.000001,
          "maximum": 1000000000,
          "description": "Explicit millimeters per Blender unit"
        },
        "expectedSourceSha256": {
          "type": "string",
          "pattern": "^[0-9a-f]{64}$"
        },
        "outputBlendFile": {
          "type": "string",
          "minLength": 1
        },
        "axis": {
          "type": "integer",
          "minimum": 0,
          "maximum": 2,
          "description": "0=X, 1=Y, 2=Z"
        },
        "mode": {
          "type": "string",
          "enum": [
            "depth",
            "split",
            "recess",
            "recess_batch",
            "joint",
            "joint_batch",
            "seam_transfer",
            "insert_from_recess"
          ]
        },
        "splitMm": {
          "type": "number",
          "minimum": -1000000,
          "maximum": 1000000
        },
        "otherSplitMm": {
          "type": "number",
          "minimum": -1000000,
          "maximum": 1000000
        },
        "bandSign": {
          "type": "integer",
          "enum": [
            -1,
            1
          ]
        },
        "travelMm": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "regions": {
          "type": "array",
          "minItems": 1,
          "maxItems": 16,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "rectangleMm",
              "fadeMm"
            ],
            "properties": {
              "rectangleMm": {
                "type": "array",
                "items": {
                  "type": "number",
                  "minimum": -1000000,
                  "maximum": 1000000
                },
                "minItems": 4,
                "maxItems": 4
              },
              "fadeMm": {
                "type": "number",
                "exclusiveMinimum": 0,
                "maximum": 1000000
              }
            }
          }
        },
        "deltaMm": {
          "type": "number",
          "minimum": -1000000,
          "maximum": 1000000
        },
        "positionMm": {
          "type": "number",
          "minimum": -1000000,
          "maximum": 1000000
        },
        "faceIds": {
          "type": "array",
          "items": {
            "type": "integer",
            "minimum": 0,
            "maximum": 99999
          },
          "minItems": 1,
          "maxItems": 1000,
          "uniqueItems": true
        },
        "faceId": {
          "type": "integer",
          "minimum": 0,
          "maximum": 99999
        },
        "rectangleMm": {
          "type": "array",
          "items": {
            "type": "number",
            "minimum": -1000000,
            "maximum": 1000000
          },
          "minItems": 4,
          "maxItems": 4,
          "description": "minA,maxA,minB,maxB in remaining local axes in ascending axis order"
        },
        "depthMm": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "otherMeshName": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "otherFaceId": {
          "type": "integer",
          "minimum": 0,
          "maximum": 99999
        },
        "tongueMm": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "clearanceMm": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "taperMm": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000,
          "default": 0
        },
        "cornerRadiusMm": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000,
          "default": 0
        },
        "cornerSegments": {
          "type": "integer",
          "minimum": 1,
          "maximum": 8,
          "default": 3
        },
        "inserts": {
          "type": "array",
          "minItems": 1,
          "maxItems": 16,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "floorFaceId",
              "insertName",
              "clearanceMm",
              "floorGapMm",
              "protrusionMm",
              "chamferMm",
              "color"
            ],
            "properties": {
              "floorFaceId": {
                "type": "integer",
                "minimum": 0,
                "maximum": 99999
              },
              "insertName": {
                "type": "string",
                "minLength": 1,
                "maxLength": 180
              },
              "clearanceMm": {
                "type": "number",
                "exclusiveMinimum": 0,
                "maximum": 1000000
              },
              "floorGapMm": {
                "type": "number",
                "exclusiveMinimum": 0,
                "maximum": 1000000
              },
              "protrusionMm": {
                "type": "number",
                "exclusiveMinimum": 0,
                "maximum": 1000000
              },
              "chamferMm": {
                "type": "number",
                "exclusiveMinimum": 0,
                "maximum": 1000000
              },
              "color": {
                "type": "array",
                "items": {
                  "type": "number",
                  "minimum": 0,
                  "maximum": 1
                },
                "minItems": 3,
                "maxItems": 3
              },
              "detail": {
                "type": "object",
                "additionalProperties": false,
                "required": [
                  "fraction",
                  "depthMm",
                  "color",
                  "emission"
                ],
                "properties": {
                  "fraction": {
                    "type": "array",
                    "items": {
                      "type": "number",
                      "minimum": 0.1,
                      "maximum": 0.9
                    },
                    "minItems": 2,
                    "maxItems": 2
                  },
                  "depthMm": {
                    "type": "number",
                    "exclusiveMinimum": 0,
                    "maximum": 1000000
                  },
                  "color": {
                    "type": "array",
                    "items": {
                      "type": "number",
                      "minimum": 0,
                      "maximum": 1
                    },
                    "minItems": 3,
                    "maxItems": 3
                  },
                  "emission": {
                    "type": "number",
                    "minimum": 0,
                    "maximum": 5
                  }
                }
              }
            }
          }
        },
        "recesses": {
          "type": "array",
          "minItems": 1,
          "maxItems": 16,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "faceId",
              "rectangleMm",
              "depthMm"
            ],
            "properties": {
              "faceId": {
                "type": "integer",
                "minimum": 0,
                "maximum": 99999
              },
              "rectangleMm": {
                "type": "array",
                "items": {
                  "type": "number",
                  "minimum": -1000000,
                  "maximum": 1000000
                },
                "minItems": 4,
                "maxItems": 4
              },
              "depthMm": {
                "type": "number",
                "exclusiveMinimum": 0,
                "maximum": 1000000
              },
              "cornerRadiusMm": {
                "type": "number",
                "minimum": 0,
                "maximum": 1000000,
                "default": 0
              },
              "cornerSegments": {
                "type": "integer",
                "minimum": 1,
                "maximum": 8,
                "default": 3
              }
            }
          }
        },
        "joints": {
          "type": "array",
          "minItems": 1,
          "maxItems": 16,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "faceId",
              "otherFaceId",
              "rectangleMm",
              "depthMm",
              "tongueMm",
              "clearanceMm"
            ],
            "properties": {
              "faceId": {
                "type": "integer",
                "minimum": 0,
                "maximum": 99999
              },
              "otherFaceId": {
                "type": "integer",
                "minimum": 0,
                "maximum": 99999
              },
              "rectangleMm": {
                "type": "array",
                "items": {
                  "type": "number",
                  "minimum": -1000000,
                  "maximum": 1000000
                },
                "minItems": 4,
                "maxItems": 4
              },
              "depthMm": {
                "type": "number",
                "exclusiveMinimum": 0,
                "maximum": 1000000
              },
              "tongueMm": {
                "type": "number",
                "exclusiveMinimum": 0,
                "maximum": 1000000
              },
              "clearanceMm": {
                "type": "number",
                "exclusiveMinimum": 0,
                "maximum": 1000000
              },
              "taperMm": {
                "type": "number",
                "minimum": 0,
                "maximum": 1000000,
                "default": 0
              },
              "cornerRadiusMm": {
                "type": "number",
                "minimum": 0,
                "maximum": 1000000,
                "default": 0
              },
              "cornerSegments": {
                "type": "integer",
                "minimum": 1,
                "maximum": 8,
                "default": 3
              }
            }
          }
        },
        "timeoutMs": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 120000,
          "default": 60000
        }
      },
      "allOf": [
        {
          "if": {
            "properties": {
              "mode": {
                "const": "depth"
              }
            }
          },
          "then": {
            "required": [
              "splitMm",
              "deltaMm"
            ]
          }
        },
        {
          "if": {
            "properties": {
              "mode": {
                "const": "split"
              }
            }
          },
          "then": {
            "required": [
              "faceIds",
              "positionMm"
            ]
          }
        },
        {
          "if": {
            "properties": {
              "mode": {
                "const": "recess"
              }
            }
          },
          "then": {
            "required": [
              "faceId",
              "rectangleMm",
              "depthMm"
            ]
          }
        },
        {
          "if": {
            "properties": {
              "mode": {
                "const": "recess_batch"
              }
            }
          },
          "then": {
            "required": [
              "recesses"
            ]
          }
        },
        {
          "if": {
            "properties": {
              "mode": {
                "const": "insert_from_recess"
              }
            }
          },
          "then": {
            "required": [
              "inserts"
            ]
          }
        },
        {
          "if": {
            "properties": {
              "mode": {
                "const": "joint"
              }
            }
          },
          "then": {
            "required": [
              "otherMeshName",
              "faceId",
              "otherFaceId",
              "rectangleMm",
              "depthMm",
              "tongueMm",
              "clearanceMm"
            ]
          }
        },
        {
          "if": {
            "properties": {
              "mode": {
                "const": "joint_batch"
              }
            }
          },
          "then": {
            "required": [
              "otherMeshName",
              "joints"
            ]
          }
        },
        {
          "if": {
            "properties": {
              "mode": {
                "const": "seam_transfer"
              }
            }
          },
          "then": {
            "required": [
              "otherMeshName",
              "splitMm",
              "otherSplitMm",
              "bandSign",
              "deltaMm",
              "travelMm",
              "regions"
            ]
          }
        }
      ]
    },
    "annotations": {
      "readOnlyHint": false,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_mesh_wall_delta_audit",
    "description": "Compare fixed world-mm line material intervals in two SHA-pinned saved meshes, independent of triangulation. Explicit interval count and maximum entry shift prevent ambiguous correspondence. Reports thin/regressed/unresolved probes; directional samples, not global thickness or print certification. No file writes or live scene mutation.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "expectedBlendFile",
        "expectedSourceSha256",
        "candidateBlendFile",
        "candidateSha256",
        "meshName",
        "mmPerWorldUnit",
        "warningMm",
        "maxEntryShiftMm",
        "probes"
      ],
      "properties": {
        "expectedBlendFile": {
          "type": "string",
          "minLength": 1
        },
        "expectedSourceSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "candidateBlendFile": {
          "type": "string",
          "minLength": 1
        },
        "candidateSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "meshName": {
          "type": "string",
          "minLength": 1
        },
        "candidateMeshName": {
          "type": "string",
          "minLength": 1
        },
        "mmPerWorldUnit": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "warningMm": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "allowedDropMm": {
          "type": "number",
          "minimum": 0,
          "default": 0
        },
        "maxEntryShiftMm": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "probes": {
          "type": "array",
          "minItems": 1,
          "maxItems": 4096,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "id",
              "originMm",
              "direction",
              "lengthMm",
              "expectedIntervals"
            ],
            "properties": {
              "id": {
                "type": "string",
                "minLength": 1
              },
              "originMm": {
                "type": "array",
                "items": {
                  "type": "number"
                },
                "minItems": 3,
                "maxItems": 3
              },
              "direction": {
                "type": "array",
                "items": {
                  "type": "number"
                },
                "minItems": 3,
                "maxItems": 3
              },
              "lengthMm": {
                "type": "number",
                "exclusiveMinimum": 0
              },
              "expectedIntervals": {
                "type": "integer",
                "minimum": 1,
                "maximum": 64
              }
            }
          }
        },
        "evaluateModifiers": {
          "type": "boolean",
          "default": true
        },
        "epsilonMm": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 0.001,
          "default": 0.00001
        },
        "minCrossingCos": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1,
          "default": 0.1
        },
        "timeoutMs": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 600000,
          "default": 120000
        }
      }
    },
    "annotations": {
      "readOnlyHint": true,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_mesh_retriangulate_candidate",
    "description": "SHA-pinned offline candidate: explicitly selected convex quad or adjacent triangle pair, compare both diagonals, require bounded warp and angle improvement for existing triangulation, preserve vertices, untouched face UVs, protected regions, material and shading, reject topology/obstacle/volume regression. Atomic cold reopen; no automatic promotion or exact self-intersection certificate.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "expectedBlendFile",
        "expectedSourceSha256",
        "mmPerUnit",
        "meshName",
        "outputBlendFile",
        "patches"
      ],
      "properties": {
        "expectedBlendFile": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "expectedSourceSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "mmPerUnit": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "timeoutMs": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 600000,
          "default": 120000
        },
        "meshName": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "outputBlendFile": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "obstacles": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1,
            "maxLength": 180
          },
          "maxItems": 64,
          "uniqueItems": true
        },
        "patches": {
          "type": "array",
          "minItems": 1,
          "maxItems": 128,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "id",
              "faceIds"
            ],
            "properties": {
              "id": {
                "type": "string",
                "minLength": 1,
                "maxLength": 180
              },
              "faceIds": {
                "type": "array",
                "minItems": 1,
                "maxItems": 2,
                "items": {
                  "type": "integer",
                  "minimum": 0
                }
              }
            }
          }
        },
        "protectedRegions": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "id",
              "minMm",
              "maxMm"
            ],
            "properties": {
              "id": {
                "type": "string",
                "minLength": 1,
                "maxLength": 180
              },
              "minMm": {
                "type": "array",
                "items": {
                  "type": "number"
                },
                "minItems": 3,
                "maxItems": 3
              },
              "maxMm": {
                "type": "array",
                "items": {
                  "type": "number"
                },
                "minItems": 3,
                "maxItems": 3
              }
            }
          },
          "maxItems": 24
        },
        "maxWarpMm": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 0.2,
          "default": 0.01
        },
        "minAngleDeg": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 60,
          "default": 5
        },
        "minImprovementDeg": {
          "type": "number",
          "minimum": 0,
          "maximum": 60,
          "default": 0.01
        },
        "maxVolumeDeltaMm3": {
          "type": "number",
          "minimum": 0,
          "default": 0.001
        }
      }
    },
    "annotations": {
      "readOnlyHint": false,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_mesh_candidate_search",
    "description": "Sequential offline search over explicit variants of one approved canonical candidate tool. Mandatory fixed-probe wall gate, optional sampled group travel gate; ranks passing variants by min chord or max absolute delta, publishes only best K to a new directory with SHA manifest. No arbitrary code, live edit, or automatic promotion. Bounded 32 variants and run budget.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "expectedBlendFile",
        "expectedSourceSha256",
        "outputDirectory",
        "operation",
        "variants",
        "wallDeltaGate"
      ],
      "properties": {
        "expectedBlendFile": {
          "type": "string"
        },
        "expectedSourceSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "outputDirectory": {
          "type": "string"
        },
        "operation": {
          "type": "string",
          "enum": [
            "blender_mesh_adaptive_bevel_candidate",
            "blender_mesh_multi_recess_candidate",
            "blender_mesh_retriangulate_candidate",
            "blender_mesh_profile_loft_candidate",
            "blender_mesh_fit_candidate",
            "blender_mesh_region_rebuild_candidate",
            "blender_mesh_interface_fit_candidate",
            "blender_mesh_surface_transition"
          ]
        },
        "variants": {
          "type": "array",
          "minItems": 1,
          "maxItems": 32,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "id",
              "args"
            ],
            "properties": {
              "id": {
                "type": "string",
                "pattern": "^[a-zA-Z0-9_-]{1,40}$"
              },
              "args": {
                "type": "object"
              }
            }
          }
        },
        "wallDeltaGate": {
          "type": "object"
        },
        "groupTravelGate": {
          "type": "object"
        },
        "objective": {
          "type": "string",
          "enum": [
            "max-min-chord",
            "min-max-absolute-delta"
          ],
          "default": "max-min-chord"
        },
        "keep": {
          "type": "integer",
          "minimum": 1,
          "maximum": 5,
          "default": 1
        },
        "maxRunMs": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 600000,
          "default": 300000
        }
      }
    },
    "annotations": {
      "readOnlyHint": false,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_mesh_region_rebuild_candidate",
    "description": "SHA-pinned offline planar regional reconstruction from explicit connected face IDs. Rebuild constrained triangulation from exact original outer and hole boundaries, remove redundant interior vertices, preserve outside faces, material/shading, affine UVs and protected AABBs; reject warped/disconnected regions or seams, area/volume/topology/obstacle regression. Cold reopen; not arbitrary curved remesh.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "expectedBlendFile",
        "expectedSourceSha256",
        "mmPerUnit",
        "meshName",
        "outputBlendFile",
        "faceIds"
      ],
      "properties": {
        "expectedBlendFile": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "expectedSourceSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "mmPerUnit": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "timeoutMs": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 600000,
          "default": 120000
        },
        "meshName": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "outputBlendFile": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "obstacles": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1,
            "maxLength": 180
          },
          "maxItems": 64,
          "uniqueItems": true
        },
        "faceIds": {
          "type": "array",
          "items": {
            "type": "integer",
            "minimum": 0
          },
          "minItems": 2,
          "maxItems": 1024,
          "uniqueItems": true
        },
        "protectedRegions": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "id",
              "minMm",
              "maxMm"
            ],
            "properties": {
              "id": {
                "type": "string",
                "minLength": 1,
                "maxLength": 180
              },
              "minMm": {
                "type": "array",
                "items": {
                  "type": "number"
                },
                "minItems": 3,
                "maxItems": 3
              },
              "maxMm": {
                "type": "array",
                "items": {
                  "type": "number"
                },
                "minItems": 3,
                "maxItems": 3
              }
            }
          },
          "maxItems": 24
        },
        "maxWarpMm": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 0.005,
          "default": 0.0001
        },
        "maxAreaDeltaMm2": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1,
          "default": 0.001
        },
        "maxVolumeDeltaMm3": {
          "type": "number",
          "minimum": 0,
          "default": 0.001
        },
        "minAngleDeg": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 60,
          "default": 5
        },
        "uvTolerance": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 0.00001,
          "default": 0.000001
        }
      }
    },
    "annotations": {
      "readOnlyHint": false,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_mesh_interface_fit_candidate",
    "description": "Atomic offline coordinated complementary tongue/pocket fit using canonical joint_batch. Explicit minimum penetration, floor gap and nominal lateral clearance, mandatory fixed world-mm wall probes on both meshes, and sampled extraction with vertex containment against partner and additional obstacles. Reject failed gates before exclusive candidate publication. No arbitrary freeform fitting, force/retention or physical clearance certification.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "expectedBlendFile",
        "expectedSourceSha256",
        "outputBlendFile",
        "meshName",
        "otherMeshName",
        "mmPerUnit",
        "axis",
        "joints",
        "minimumPenetrationMm",
        "minimumFloorGapMm",
        "minimumClearanceMm",
        "movingWallGate",
        "fixedWallGate"
      ],
      "properties": {
        "expectedBlendFile": {
          "type": "string",
          "minLength": 1
        },
        "expectedSourceSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "outputBlendFile": {
          "type": "string",
          "minLength": 1
        },
        "meshName": {
          "type": "string",
          "minLength": 1
        },
        "otherMeshName": {
          "type": "string",
          "minLength": 1
        },
        "mmPerUnit": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "axis": {
          "type": "integer",
          "minimum": 0,
          "maximum": 2
        },
        "joints": {
          "type": "array",
          "minItems": 1,
          "maxItems": 16,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "faceId",
              "otherFaceId",
              "rectangleMm",
              "depthMm",
              "tongueMm",
              "clearanceMm"
            ],
            "properties": {
              "faceId": {
                "type": "integer",
                "minimum": 0,
                "maximum": 99999
              },
              "otherFaceId": {
                "type": "integer",
                "minimum": 0,
                "maximum": 99999
              },
              "rectangleMm": {
                "type": "array",
                "items": {
                  "type": "number"
                },
                "minItems": 4,
                "maxItems": 4
              },
              "depthMm": {
                "type": "number",
                "exclusiveMinimum": 0
              },
              "tongueMm": {
                "type": "number",
                "exclusiveMinimum": 0
              },
              "clearanceMm": {
                "type": "number",
                "exclusiveMinimum": 0
              },
              "taperMm": {
                "type": "number",
                "minimum": 0,
                "default": 0
              },
              "cornerRadiusMm": {
                "type": "number",
                "minimum": 0,
                "default": 0
              },
              "cornerSegments": {
                "type": "integer",
                "minimum": 1,
                "maximum": 8,
                "default": 3
              }
            }
          }
        },
        "minimumPenetrationMm": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "minimumFloorGapMm": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "minimumClearanceMm": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "movingWallGate": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "warningMm",
            "maxEntryShiftMm",
            "probes"
          ],
          "properties": {
            "warningMm": {
              "type": "number",
              "exclusiveMinimum": 0
            },
            "allowedDropMm": {
              "type": "number",
              "minimum": 0,
              "default": 0
            },
            "maxEntryShiftMm": {
              "type": "number",
              "exclusiveMinimum": 0
            },
            "probes": {
              "type": "array",
              "minItems": 1,
              "maxItems": 256,
              "items": {
                "type": "object",
                "additionalProperties": false,
                "required": [
                  "id",
                  "originMm",
                  "direction",
                  "lengthMm",
                  "expectedIntervals"
                ],
                "properties": {
                  "id": {
                    "type": "string",
                    "minLength": 1
                  },
                  "originMm": {
                    "type": "array",
                    "items": {
                      "type": "number"
                    },
                    "minItems": 3,
                    "maxItems": 3
                  },
                  "direction": {
                    "type": "array",
                    "items": {
                      "type": "number"
                    },
                    "minItems": 3,
                    "maxItems": 3
                  },
                  "lengthMm": {
                    "type": "number",
                    "exclusiveMinimum": 0
                  },
                  "expectedIntervals": {
                    "type": "integer",
                    "minimum": 1,
                    "maximum": 64
                  }
                }
              }
            }
          }
        },
        "fixedWallGate": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "warningMm",
            "maxEntryShiftMm",
            "probes"
          ],
          "properties": {
            "warningMm": {
              "type": "number",
              "exclusiveMinimum": 0
            },
            "allowedDropMm": {
              "type": "number",
              "minimum": 0,
              "default": 0
            },
            "maxEntryShiftMm": {
              "type": "number",
              "exclusiveMinimum": 0
            },
            "probes": {
              "type": "array",
              "minItems": 1,
              "maxItems": 256,
              "items": {
                "type": "object",
                "additionalProperties": false,
                "required": [
                  "id",
                  "originMm",
                  "direction",
                  "lengthMm",
                  "expectedIntervals"
                ],
                "properties": {
                  "id": {
                    "type": "string",
                    "minLength": 1
                  },
                  "originMm": {
                    "type": "array",
                    "items": {
                      "type": "number"
                    },
                    "minItems": 3,
                    "maxItems": 3
                  },
                  "direction": {
                    "type": "array",
                    "items": {
                      "type": "number"
                    },
                    "minItems": 3,
                    "maxItems": 3
                  },
                  "lengthMm": {
                    "type": "number",
                    "exclusiveMinimum": 0
                  },
                  "expectedIntervals": {
                    "type": "integer",
                    "minimum": 1,
                    "maximum": 64
                  }
                }
              }
            }
          }
        },
        "obstacles": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          },
          "maxItems": 16,
          "uniqueItems": true
        },
        "extractionSamples": {
          "type": "integer",
          "minimum": 3,
          "maximum": 101,
          "default": 41
        },
        "timeoutMs": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 120000,
          "default": 60000
        }
      }
    },
    "annotations": {
      "readOnlyHint": false,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_mesh_surface_transition",
    "description": "Offline fixed-boundary local relaxation of explicit connected faces. Locks boundary, protected face AABBs, sharp/seam and material/shading/UV discontinuities; bounds displacement, volume, face area/normal change, dihedral improvement and obstacle/topology regression. Preserves topology and UV coordinates (not UV stretch). Cold reopen, no automatic promotion or printability guarantee.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "expectedBlendFile",
        "expectedSourceSha256",
        "mmPerUnit",
        "meshName",
        "outputBlendFile",
        "faceIds",
        "maxDisplacementMm",
        "maxVolumeDeltaMm3"
      ],
      "properties": {
        "expectedBlendFile": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "expectedSourceSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "mmPerUnit": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "timeoutMs": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 600000,
          "default": 120000
        },
        "meshName": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "outputBlendFile": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "obstacles": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1,
            "maxLength": 180
          },
          "maxItems": 64,
          "uniqueItems": true
        },
        "faceIds": {
          "type": "array",
          "items": {
            "type": "integer",
            "minimum": 0
          },
          "minItems": 2,
          "maxItems": 4096,
          "uniqueItems": true
        },
        "protectedRegions": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "id",
              "minMm",
              "maxMm"
            ],
            "properties": {
              "id": {
                "type": "string",
                "minLength": 1,
                "maxLength": 180
              },
              "minMm": {
                "type": "array",
                "items": {
                  "type": "number"
                },
                "minItems": 3,
                "maxItems": 3
              },
              "maxMm": {
                "type": "array",
                "items": {
                  "type": "number"
                },
                "minItems": 3,
                "maxItems": 3
              }
            }
          },
          "maxItems": 24
        },
        "iterations": {
          "type": "integer",
          "minimum": 1,
          "maximum": 40,
          "default": 6
        },
        "strength": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 0.5,
          "default": 0.25
        },
        "maxDisplacementMm": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "maxVolumeDeltaMm3": {
          "type": "number",
          "minimum": 0
        },
        "minNormalDot": {
          "type": "number",
          "minimum": 0.1,
          "maximum": 1,
          "default": 0.8
        },
        "minAreaRatio": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1,
          "default": 0.5
        },
        "minImprovementDeg": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 90,
          "default": 0.1
        },
        "maxPeakIncreaseDeg": {
          "type": "number",
          "minimum": 0,
          "maximum": 45,
          "default": 0
        }
      }
    },
    "annotations": {
      "readOnlyHint": false,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_mesh_semantic_segmentation",
    "description": "Read-only explicit caller-labeled face seed segmentation on a SHA-pinned saved raw mesh. Graph-hop expansion respects material, sharp/seam and dihedral barriers; reports ties and unreachable faces as unknown, local areas and source face IDs. Not automatic AI semantic inference.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "expectedBlendFile",
        "expectedSourceSha256",
        "meshName",
        "mmPerUnit",
        "seeds"
      ],
      "properties": {
        "expectedBlendFile": {
          "type": "string",
          "minLength": 1
        },
        "expectedSourceSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "meshName": {
          "type": "string",
          "minLength": 1
        },
        "mmPerUnit": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "timeoutMs": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 600000,
          "default": 120000
        },
        "seeds": {
          "type": "array",
          "minItems": 1,
          "maxItems": 24,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "label",
              "faceIds"
            ],
            "properties": {
              "label": {
                "type": "string",
                "minLength": 1
              },
              "faceIds": {
                "type": "array",
                "items": {
                  "type": "integer",
                  "minimum": 0,
                  "maximum": 99999
                },
                "minItems": 1,
                "maxItems": 1024,
                "uniqueItems": true
              }
            }
          }
        },
        "maxHops": {
          "type": "integer",
          "minimum": 0,
          "maximum": 10000,
          "default": 128
        },
        "maxDihedralDeg": {
          "type": "number",
          "minimum": 0,
          "maximum": 180,
          "default": 35
        },
        "stopAtMaterial": {
          "type": "boolean",
          "default": true
        },
        "stopAtSeams": {
          "type": "boolean",
          "default": true
        },
        "stopAtSharp": {
          "type": "boolean",
          "default": true
        }
      }
    },
    "annotations": {
      "readOnlyHint": true,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_mesh_reference_alignment",
    "description": "Read-only orthographic alignment audit with SHA-pinned saved raw mesh and independent PNG/JPEG reference declared by caller. Explicit world-mm camera frame and vertex-to-pixel landmarks, pixel RMS/max residuals, optional diagnostic uniform 2D scale/translation proposal. No auto-mutation, inferred landmarks, provenance or visibility certification.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "expectedBlendFile",
        "expectedSourceSha256",
        "meshName",
        "mmPerUnit",
        "referenceImageFile",
        "referenceSha256",
        "referenceProvenance",
        "view",
        "landmarks",
        "tolerancePx"
      ],
      "properties": {
        "expectedBlendFile": {
          "type": "string",
          "minLength": 1
        },
        "expectedSourceSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "meshName": {
          "type": "string",
          "minLength": 1
        },
        "mmPerUnit": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "timeoutMs": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 600000,
          "default": 120000
        },
        "referenceImageFile": {
          "type": "string",
          "minLength": 1
        },
        "referenceSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "referenceProvenance": {
          "type": "string",
          "minLength": 8,
          "maxLength": 500
        },
        "view": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "centerWorldMm",
            "viewFromWorld",
            "upWorld",
            "widthMm",
            "heightMm"
          ],
          "properties": {
            "centerWorldMm": {
              "type": "array",
              "items": {
                "type": "number"
              },
              "minItems": 3,
              "maxItems": 3
            },
            "viewFromWorld": {
              "type": "array",
              "items": {
                "type": "number"
              },
              "minItems": 3,
              "maxItems": 3
            },
            "upWorld": {
              "type": "array",
              "items": {
                "type": "number"
              },
              "minItems": 3,
              "maxItems": 3
            },
            "widthMm": {
              "type": "number",
              "exclusiveMinimum": 0
            },
            "heightMm": {
              "type": "number",
              "exclusiveMinimum": 0
            }
          }
        },
        "landmarks": {
          "type": "array",
          "minItems": 2,
          "maxItems": 128,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "id",
              "vertexId",
              "pixel"
            ],
            "properties": {
              "id": {
                "type": "string",
                "pattern": "^[A-Za-z0-9_-]{1,80}$"
              },
              "vertexId": {
                "type": "integer",
                "minimum": 0,
                "maximum": 99999
              },
              "pixel": {
                "type": "array",
                "items": {
                  "type": "number"
                },
                "minItems": 2,
                "maxItems": 2
              }
            }
          }
        },
        "tolerancePx": {
          "type": "number",
          "exclusiveMinimum": 0
        }
      }
    },
    "annotations": {
      "readOnlyHint": true,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_mesh_multiview_compare",
    "description": "SHA-pinned before/after orthographic geometry comparison in identical explicit world-mm views. CPU first-hit depth sampling with fixed pixel grid, silhouette IoU, added/removed pixels, depth deltas and file-backed shaded triptych PNGs. New output directory only; no auto-framing, materials, hidden geometry or artistic acceptance certification.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "expectedBlendFile",
        "expectedSourceSha256",
        "meshName",
        "mmPerUnit",
        "candidateBlendFile",
        "candidateSha256",
        "views",
        "depthToleranceMm",
        "outputDirectory"
      ],
      "properties": {
        "expectedBlendFile": {
          "type": "string",
          "minLength": 1
        },
        "expectedSourceSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "meshName": {
          "type": "string",
          "minLength": 1
        },
        "mmPerUnit": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "timeoutMs": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 600000,
          "default": 120000
        },
        "candidateBlendFile": {
          "type": "string",
          "minLength": 1
        },
        "candidateSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "candidateMeshName": {
          "type": "string",
          "minLength": 1
        },
        "views": {
          "type": "array",
          "minItems": 1,
          "maxItems": 8,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "id",
              "centerWorldMm",
              "viewFromWorld",
              "upWorld",
              "widthMm",
              "heightMm",
              "halfDepthMm"
            ],
            "properties": {
              "id": {
                "type": "string",
                "pattern": "^[A-Za-z0-9_-]{1,80}$"
              },
              "centerWorldMm": {
                "type": "array",
                "items": {
                  "type": "number"
                },
                "minItems": 3,
                "maxItems": 3
              },
              "viewFromWorld": {
                "type": "array",
                "items": {
                  "type": "number"
                },
                "minItems": 3,
                "maxItems": 3
              },
              "upWorld": {
                "type": "array",
                "items": {
                  "type": "number"
                },
                "minItems": 3,
                "maxItems": 3
              },
              "widthMm": {
                "type": "number",
                "exclusiveMinimum": 0
              },
              "heightMm": {
                "type": "number",
                "exclusiveMinimum": 0
              },
              "halfDepthMm": {
                "type": "number",
                "exclusiveMinimum": 0
              }
            }
          }
        },
        "resolution": {
          "type": "integer",
          "minimum": 32,
          "maximum": 256,
          "default": 128
        },
        "depthToleranceMm": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "outputDirectory": {
          "type": "string",
          "minLength": 1
        }
      }
    },
    "annotations": {
      "readOnlyHint": false,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_mesh_shading_audit",
    "description": "Read-only SHA-pinned raw local-space face/corner normal audit for explicit face IDs or whole mesh. Reports excessive deviation, unmarked corner normal splits, high-angle smooth edges, degenerate/boundary/nonmanifold evidence; flat and marked sharp edges count as intentional. No automatic repair, modifier or shader evaluation.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "expectedBlendFile",
        "expectedSourceSha256",
        "mmPerUnit",
        "meshName"
      ],
      "properties": {
        "expectedBlendFile": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "expectedSourceSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "mmPerUnit": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "timeoutMs": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 600000,
          "default": 120000
        },
        "meshName": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "faceIds": {
          "type": "array",
          "items": {
            "type": "integer",
            "minimum": 0,
            "maximum": 99999
          },
          "minItems": 1,
          "maxItems": 4096,
          "uniqueItems": true
        },
        "maxCornerDeviationDeg": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 180,
          "default": 45
        },
        "maxSmoothNormalJumpDeg": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 180,
          "default": 10
        },
        "maxSmoothDihedralDeg": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 180,
          "default": 60
        },
        "detailLimit": {
          "type": "integer",
          "minimum": 0,
          "maximum": 200,
          "default": 30
        }
      }
    },
    "annotations": {
      "readOnlyHint": true,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_mesh_uv_regional_unwrap",
    "description": "Offline bounded regional planar UV unwrap: explicit connected face charts and local projection bases, uniform scale into caller-chosen UV rectangles, existing layer only. Preserves geometry, other layers, outside loops, pins, flags and seams; rejects excessive normal angle, degenerate selected UVs, overlaps involving selected triangles and pin movement. Cold reopen. Not general conformal unwrap or global packing.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "expectedBlendFile",
        "expectedSourceSha256",
        "mmPerUnit",
        "meshName",
        "outputBlendFile",
        "uvLayer",
        "charts"
      ],
      "properties": {
        "expectedBlendFile": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "expectedSourceSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "mmPerUnit": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "timeoutMs": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 600000,
          "default": 120000
        },
        "meshName": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "outputBlendFile": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "uvLayer": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "charts": {
          "type": "array",
          "minItems": 1,
          "maxItems": 32,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "id",
              "faceIds",
              "originLocalMm",
              "normalLocal",
              "xDirectionLocal",
              "uvRect"
            ],
            "properties": {
              "id": {
                "type": "string",
                "minLength": 1,
                "maxLength": 180
              },
              "faceIds": {
                "type": "array",
                "items": {
                  "type": "integer",
                  "minimum": 0,
                  "maximum": 99999
                },
                "minItems": 1,
                "maxItems": 4096,
                "uniqueItems": true
              },
              "originLocalMm": {
                "type": "array",
                "items": {
                  "type": "number"
                },
                "minItems": 3,
                "maxItems": 3
              },
              "normalLocal": {
                "type": "array",
                "items": {
                  "type": "number"
                },
                "minItems": 3,
                "maxItems": 3
              },
              "xDirectionLocal": {
                "type": "array",
                "items": {
                  "type": "number"
                },
                "minItems": 3,
                "maxItems": 3
              },
              "uvRect": {
                "type": "array",
                "items": {
                  "type": "number",
                  "minimum": 0,
                  "maximum": 1
                },
                "minItems": 4,
                "maxItems": 4
              },
              "maxNormalAngleDeg": {
                "type": "number",
                "exclusiveMinimum": 0,
                "maximum": 80,
                "default": 20
              }
            }
          }
        },
        "overlapAreaTolerance": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 0.00001,
          "default": 1e-8
        }
      }
    },
    "annotations": {
      "readOnlyHint": false,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_material_batch_candidate",
    "description": "Atomic SHA-pinned offline batch creation of new opaque Principled PBR materials with explicit linear RGB, metallic, roughness and emission, assigned only to selected face IDs across named static local meshes. Append slots, preserve original material datablocks, other assignments, topology, UV and normals. Cold reopen checks new node parameters and links. No editing existing shaders or auto promotion.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "expectedBlendFile",
        "expectedSourceSha256",
        "mmPerUnit",
        "outputBlendFile",
        "materials",
        "assignments"
      ],
      "properties": {
        "expectedBlendFile": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "expectedSourceSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "mmPerUnit": {
          "type": "number",
          "exclusiveMinimum": 0
        },
        "timeoutMs": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 600000,
          "default": 120000
        },
        "outputBlendFile": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "materials": {
          "type": "array",
          "minItems": 1,
          "maxItems": 32,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "name",
              "baseColorLinear",
              "metallic",
              "roughness"
            ],
            "properties": {
              "name": {
                "type": "string",
                "minLength": 1,
                "maxLength": 63
              },
              "baseColorLinear": {
                "type": "array",
                "items": {
                  "type": "number",
                  "minimum": 0,
                  "maximum": 1
                },
                "minItems": 3,
                "maxItems": 3
              },
              "metallic": {
                "type": "number",
                "minimum": 0,
                "maximum": 1
              },
              "roughness": {
                "type": "number",
                "minimum": 0,
                "maximum": 1
              },
              "emissionColorLinear": {
                "type": "array",
                "items": {
                  "type": "number",
                  "minimum": 0,
                  "maximum": 1
                },
                "minItems": 3,
                "maxItems": 3,
                "default": [
                  0,
                  0,
                  0
                ]
              },
              "emissionStrength": {
                "type": "number",
                "minimum": 0,
                "maximum": 100,
                "default": 0
              }
            }
          }
        },
        "assignments": {
          "type": "array",
          "minItems": 1,
          "maxItems": 64,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "meshName",
              "faceIds",
              "materialName"
            ],
            "properties": {
              "meshName": {
                "type": "string",
                "minLength": 1,
                "maxLength": 180
              },
              "faceIds": {
                "type": "array",
                "items": {
                  "type": "integer",
                  "minimum": 0,
                  "maximum": 99999
                },
                "minItems": 1,
                "maxItems": 4096,
                "uniqueItems": true
              },
              "materialName": {
                "type": "string",
                "minLength": 1,
                "maxLength": 63
              }
            }
          }
        }
      }
    },
    "annotations": {
      "readOnlyHint": false,
      "destructiveHint": false
    }
  }
];

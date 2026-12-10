// Generated from explicit standalone allowlist; regenerate via scripts/generate-blender-animation-proxy.mjs.
import type { BridgeToolSchema } from './types.js';
export const blenderAnimationSchemas: BridgeToolSchema[] = [
  {
    "name": "blender_animation_package_audit",
    "description": "Offline SHA-pinned GLB audit against explicit articulated appendage contract (C10E-compatible sides/bones/clips). Validates isolated rotation channels, skeleton hierarchy and skin inventory, dense key times and rest-relative angular magnitudes. No axis, deformation or runtime certification.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "glbPath",
        "expectedSha256",
        "contractPath",
        "expectedContractSha256",
        "side"
      ],
      "properties": {
        "glbPath": {
          "type": "string"
        },
        "expectedSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "contractPath": {
          "type": "string"
        },
        "expectedContractSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "side": {
          "type": "string"
        },
        "timeToleranceSeconds": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 0.01,
          "default": 0.00001
        },
        "angularMagnitudeToleranceDeg": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 5,
          "default": 0.01
        }
      }
    },
    "annotations": {
      "readOnlyHint": true,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_skinning_deformation_audit",
    "description": "Offline SHA-pinned Blender evaluation of four skinning configurations (linear, preserve-volume, corrective-smooth, combined) for named mesh/action/frame sets. Exact point-ID correspondence; world-mm per-vertex deltas, P95/max, worst vertex and weights; optional full per-frame/per-mesh evidence. Read only; not GPU/GLB/Godot parity or a repair.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "expectedBlendFile",
        "expectedSourceSha256",
        "armatureName",
        "meshNames",
        "clips",
        "mmPerUnit",
        "thresholdMm"
      ],
      "properties": {
        "expectedBlendFile": {
          "type": "string"
        },
        "expectedSourceSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "armatureName": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "meshNames": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1,
            "maxLength": 180
          },
          "minItems": 1,
          "maxItems": 128,
          "uniqueItems": true
        },
        "clips": {
          "type": "array",
          "minItems": 1,
          "maxItems": 32,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "actionName",
              "frames"
            ],
            "properties": {
              "actionName": {
                "type": "string",
                "minLength": 1,
                "maxLength": 180
              },
              "slotIdentifier": {
                "type": "string",
                "minLength": 1,
                "maxLength": 180
              },
              "frames": {
                "type": "array",
                "items": {
                  "type": "number",
                  "minimum": -100000,
                  "maximum": 100000
                },
                "minItems": 1,
                "maxItems": 300,
                "uniqueItems": true
              }
            }
          }
        },
        "mmPerUnit": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "thresholdMm": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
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
    "name": "blender_rig_retarget_plan",
    "description": "Offline SHA-pinned local rotation retarget plan for two Blender rigs. Explicit one-to-one bone and parent anchor mappings, proper source-to-target armature-space quaternion, rest matrices, signed axis probes, protected unmapped targets, hierarchy/constraint/driver checks and length ratios. Read only; not a transfer or IK solver. Check eligible before using.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "sourceBlendFile",
        "sourceSha256",
        "sourceArmatureName",
        "targetBlendFile",
        "targetSha256",
        "targetArmatureName",
        "sourceToTargetWxyz",
        "sourceMmPerUnit",
        "targetMmPerUnit",
        "bonePairs"
      ],
      "properties": {
        "sourceBlendFile": {
          "type": "string"
        },
        "sourceSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "sourceArmatureName": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "targetBlendFile": {
          "type": "string"
        },
        "targetSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "targetArmatureName": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "sourceToTargetWxyz": {
          "type": "array",
          "items": {
            "type": "number"
          },
          "minItems": 4,
          "maxItems": 4
        },
        "sourceMmPerUnit": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "targetMmPerUnit": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "bonePairs": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "source",
              "target"
            ],
            "properties": {
              "source": {
                "type": "string",
                "minLength": 1,
                "maxLength": 180
              },
              "target": {
                "type": "string",
                "minLength": 1,
                "maxLength": 180
              }
            }
          },
          "minItems": 1,
          "maxItems": 512
        },
        "anchorPairs": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "source",
              "target"
            ],
            "properties": {
              "source": {
                "type": "string",
                "minLength": 1,
                "maxLength": 180
              },
              "target": {
                "type": "string",
                "minLength": 1,
                "maxLength": 180
              }
            }
          },
          "maxItems": 512,
          "default": []
        },
        "protectedTargetBones": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1,
            "maxLength": 180
          },
          "maxItems": 1024,
          "uniqueItems": true,
          "default": []
        },
        "probeAngleDeg": {
          "type": "number",
          "minimum": 1,
          "maximum": 120,
          "default": 30
        },
        "axisToleranceDeg": {
          "type": "number",
          "minimum": 0.0001,
          "maximum": 1,
          "default": 0.01
        },
        "outputPath": {
          "type": "string"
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
      "readOnlyHint": false,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_animation_retarget_candidate",
    "description": "Offline SHA-pinned eligible V3 plan revalidation and local quaternion rotation-only Action transfer to a new QA .blend. Copy explicit target base Action, preserve nonselected F-curves, leave inactive, verify cold reopen, quaternion continuity, key/midpoint rotation error, inventory and originals; refuse publication on failure. No live delivery, no automatic IK/translation/scale/visual acceptance.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "planPath",
        "planSha256",
        "sourceActionName",
        "targetBaseActionName",
        "candidateActionName",
        "sourceStartFrame",
        "sourceEndFrame",
        "targetStartFrame",
        "outputBlendFile"
      ],
      "properties": {
        "planPath": {
          "type": "string"
        },
        "planSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "sourceActionName": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "sourceSlotIdentifier": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "targetBaseActionName": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "targetSlotIdentifier": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "candidateActionName": {
          "type": "string",
          "minLength": 1,
          "maxLength": 180
        },
        "sourceStartFrame": {
          "type": "integer",
          "minimum": -100000,
          "maximum": 100000
        },
        "sourceEndFrame": {
          "type": "integer",
          "minimum": -100000,
          "maximum": 100000
        },
        "targetStartFrame": {
          "type": "integer",
          "minimum": -100000,
          "maximum": 100000
        },
        "angularToleranceDeg": {
          "type": "number",
          "minimum": 0.0001,
          "maximum": 5,
          "default": 0.1
        },
        "outputBlendFile": {
          "type": "string"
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
      "readOnlyHint": false,
      "destructiveHint": false
    }
  },
  {
    "name": "blender_animation_runtime_audit",
    "description": "SHA-pinned isolated Godot headless GLTFDocument runtime audit. V1 gate, AnimationPlayer seek, full local quaternion/position/scale and CPU linear skinning from actual imported skeleton, weights and inverse binds against raw GLB at keys and midpoints. No GPU or project-specific import certification. Check eligible.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "glbPath",
        "expectedSha256",
        "contractPath",
        "expectedContractSha256",
        "side"
      ],
      "properties": {
        "glbPath": {
          "type": "string"
        },
        "expectedSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "contractPath": {
          "type": "string"
        },
        "expectedContractSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "side": {
          "type": "string"
        },
        "angularToleranceDeg": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 5,
          "default": 0.01
        },
        "positionToleranceUnits": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 0.01,
          "default": 0.00001
        },
        "skinToleranceUnits": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 0.01,
          "default": 0.0001
        },
        "scaleTolerance": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 0.01,
          "default": 0.00001
        },
        "timeToleranceSeconds": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 0.01,
          "default": 0.00001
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
    "name": "blender_animation_package_export",
    "description": "Offline guarded export of explicit rig/mesh/rotation-only Action sets from SHA-pinned .blend into new local GLB package with source-derived animation contract, mandatory V1 and Godot V5 gates, evidence and SHA manifest. Linear skin profile only; refuses advanced modifiers and unapproved tracks. No production/live delivery.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "sourceBlendFile",
        "sourceSha256",
        "outputDirectory",
        "fps",
        "sides"
      ],
      "properties": {
        "sourceBlendFile": {
          "type": "string"
        },
        "sourceSha256": {
          "type": "string",
          "pattern": "^[a-f0-9]{64}$"
        },
        "outputDirectory": {
          "type": "string"
        },
        "fps": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 240
        },
        "sides": {
          "type": "array",
          "minItems": 1,
          "maxItems": 4,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "side",
              "armatureName",
              "animatedBones",
              "meshNames",
              "clips"
            ],
            "properties": {
              "side": {
                "type": "string",
                "pattern": "^[A-Za-z0-9_-]{1,60}$"
              },
              "armatureName": {
                "type": "string",
                "minLength": 1,
                "maxLength": 180
              },
              "animatedBones": {
                "type": "array",
                "items": {
                  "type": "string",
                  "minLength": 1,
                  "maxLength": 180
                },
                "minItems": 1,
                "maxItems": 128,
                "uniqueItems": true
              },
              "meshNames": {
                "type": "array",
                "items": {
                  "type": "string",
                  "minLength": 1,
                  "maxLength": 180
                },
                "minItems": 1,
                "maxItems": 128,
                "uniqueItems": true
              },
              "clips": {
                "type": "array",
                "minItems": 1,
                "maxItems": 32,
                "items": {
                  "type": "object",
                  "additionalProperties": false,
                  "required": [
                    "name",
                    "actionName",
                    "startFrame",
                    "endFrame"
                  ],
                  "properties": {
                    "name": {
                      "type": "string",
                      "pattern": "^[A-Za-z0-9_-]{1,60}$"
                    },
                    "actionName": {
                      "type": "string",
                      "minLength": 1,
                      "maxLength": 180
                    },
                    "startFrame": {
                      "type": "integer",
                      "minimum": -100000,
                      "maximum": 100000
                    },
                    "endFrame": {
                      "type": "integer",
                      "minimum": -100000,
                      "maximum": 100000
                    }
                  }
                }
              }
            }
          }
        },
        "midpointToleranceDeg": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1,
          "default": 0.01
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
      "readOnlyHint": false,
      "destructiveHint": false
    }
  }
];

"""The published OpenAPI document for the public contribution + dataset API.

The port of `server/services/openapi-spec.ts`, served at `GET /api/openapi.json`
by :mod:`pinakes.routers.openapi`. Hand-authored OpenAPI 3.0, and deliberately
**not** FastAPI's own ``/openapi.json``: this document describes the *published*
surface — the contribution writes, their auth, and the dataset endpoints — where
the generated one describes every route this process happens to register,
including the 501 catalog's complement and the parity endpoints. Two documents,
two audiences; the baseline has both paths and they are not the same document.

Pure: no environment, no clock, no filesystem. That is what lets the served
document and the committed snapshot at ``docs/reference/openapi.json`` be byte-identical,
and lets a test assert it — which is the whole guard on this file. The
TypeScript's own `openapi-spec.test.ts` makes the same assertion against the same
snapshot, so the two backends publish the same bytes during the cutover and the
snapshot keeps a generator afterwards.

Key **order** is preserved from the TypeScript rather than tidied: it is what
``JSON.stringify`` wrote, so it is what a byte-for-byte comparison of the two
served documents sees.
"""

from __future__ import annotations

from typing import Any

#: Dataset export/serialisation formats, as the spec enumerates them.
DATASET_FORMATS = ["cldf", "csv", "tsv", "json"]


def _contribution_schema() -> dict[str, Any]:
    return {
        "type": "object",
        "required": ["entityType", "action", "entityData", "sources"],
        "properties": {
            "entityType": {
                "type": "string",
                "description": "The kind of entity this contribution concerns.",
                "example": "civilization",
            },
            "action": {"type": "string", "enum": ["add", "edit", "flag"]},
            "entityId": {
                "type": "string",
                "description": (
                    "Existing entity id — required for 'edit' and 'flag' actions."
                ),
            },
            "entityData": {
                "type": "object",
                "description": (
                    "Entity fields (required fields depend on entityType)."
                ),
                "additionalProperties": True,
            },
            "sources": {
                "type": "array",
                "minItems": 1,
                "description": (
                    "At least one source citation is required (except for flags)."
                ),
                "items": {
                    "type": "object",
                    "required": ["title"],
                    "properties": {
                        "title": {"type": "string"},
                        "url": {"type": "string", "format": "uri"},
                        "author": {"type": "string"},
                        "year": {"type": "integer"},
                        "license": {"type": "string"},
                    },
                },
            },
            "confidence": {
                "type": "integer",
                "minimum": 1,
                "maximum": 100,
                "default": 50,
            },
            "contributorName": {"type": "string"},
            "contributorEmail": {"type": "string", "format": "email"},
            "notes": {"type": "string"},
        },
    }


def _error_schema() -> dict[str, Any]:
    return {
        "type": "object",
        "properties": {
            "message": {"type": "string"},
            "errors": {"type": "array", "items": {"type": "string"}},
            "warnings": {"type": "array", "items": {"type": "string"}},
        },
    }


def _dataset_release_metadata_schema() -> dict[str, Any]:
    return {
        "type": "object",
        "description": (
            "Metadata for a versioned dataset release: semver version, DOI, "
            "license, and row counts."
        ),
        "properties": {
            "title": {"type": "string"},
            "description": {"type": "string"},
            "version": {
                "type": "string",
                "description": "Semver version of this release.",
                "example": "1.0.0",
            },
            "releaseDate": {"type": "string", "format": "date-time"},
            "doi": {
                "type": "string",
                "nullable": True,
                "description": "Minted DOI (null when DOI minting is disabled).",
            },
            "doiUrl": {"type": "string", "nullable": True, "format": "uri"},
            "license": {"type": "string", "example": "CC-BY-4.0"},
            "source": {"type": "string"},
            "format": {"type": "string", "enum": DATASET_FORMATS},
            "fileCount": {"type": "integer"},
            "totalRows": {"type": "integer"},
            "datasets": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "id": {"type": "string"},
                        "name": {"type": "string"},
                        "fileCount": {"type": "integer"},
                        "totalRows": {"type": "integer"},
                    },
                },
            },
        },
    }


def _error_response(description: str) -> dict[str, Any]:
    return {
        "description": description,
        "content": {
            "application/json": {"schema": {"$ref": "#/components/schemas/Error"}}
        },
    }


def _release_metadata_response(description: str) -> dict[str, Any]:
    return {
        "description": description,
        "content": {
            "application/json": {
                "schema": {"$ref": "#/components/schemas/DatasetReleaseMetadata"}
            }
        },
    }


def _dataset_query_parameters() -> list[dict[str, Any]]:
    return [
        {
            "name": "format",
            "in": "query",
            "schema": {"type": "string", "enum": DATASET_FORMATS},
        },
        {
            "name": "datasets",
            "in": "query",
            "description": "Comma-separated dataset profile ids (default: all).",
            "schema": {"type": "string"},
        },
    ]


def _id_path_parameter() -> dict[str, Any]:
    return {"name": "id", "in": "path", "required": True, "schema": {"type": "string"}}


def build_openapi_spec() -> dict[str, Any]:
    """The document, built fresh. Pure — same bytes on every call."""
    return {
        "openapi": "3.0.3",
        "info": {
            "title": "pinakes Public API",
            "version": "1.1.0",
            "description": (
                "Programmatic contribution + read API plus a versioned public "
                "dataset API. Contribution write endpoints require an API key "
                "(via the 'X-API-Key' header or 'Authorization: Bearer <key>') "
                "when the server is configured with CONTRIBUTION_API_KEYS, and "
                "are rate-limited per key. Read endpoints are open. Submitted "
                "contributions enter a review queue; they are never written to "
                "the live dataset unreviewed. The dataset API exposes citable, "
                "versioned snapshots (semver + optional DOI) and a full-dataset "
                "download endpoint."
            ),
        },
        "servers": [{"url": "/", "description": "This pinakes instance"}],
        "components": {
            "securitySchemes": {
                "ApiKeyAuth": {
                    "type": "apiKey",
                    "in": "header",
                    "name": "X-API-Key",
                    "description": "A contribution API key.",
                },
                "BearerAuth": {
                    "type": "http",
                    "scheme": "bearer",
                    "description": "A contribution API key passed as a bearer token.",
                },
            },
            "schemas": {
                "ContributionInput": _contribution_schema(),
                "DatasetReleaseMetadata": _dataset_release_metadata_schema(),
                "Error": _error_schema(),
            },
        },
        "paths": {
            "/api/dataset/release": {
                "get": {
                    "summary": (
                        "Current dataset release metadata (version, DOI, "
                        "license, row counts)."
                    ),
                    "tags": ["Dataset"],
                    "security": [],
                    "parameters": _dataset_query_parameters(),
                    "responses": {
                        "200": _release_metadata_response("Release metadata."),
                        "400": _error_response("Invalid request."),
                    },
                },
                "post": {
                    "summary": (
                        "Mint a new versioned dataset release "
                        "(semver + changelog + DOI)."
                    ),
                    "tags": ["Dataset"],
                    "security": [],
                    "requestBody": {
                        "required": False,
                        "content": {
                            "application/json": {
                                "schema": {
                                    "type": "object",
                                    "properties": {
                                        "version": {
                                            "type": "string",
                                            "description": (
                                                "Explicit semver; overrides "
                                                "changelog-derived versioning."
                                            ),
                                        },
                                        "previousVersion": {"type": "string"},
                                        "format": {
                                            "type": "string",
                                            "enum": DATASET_FORMATS,
                                        },
                                        "datasets": {
                                            "type": "array",
                                            "items": {"type": "string"},
                                        },
                                    },
                                }
                            }
                        },
                    },
                    "responses": {
                        "201": _release_metadata_response(
                            "The minted release metadata."
                        ),
                        "400": _error_response("Invalid request."),
                    },
                },
            },
            "/api/dataset/full": {
                "get": {
                    "summary": (
                        "Download the full dataset (all profiles + release "
                        "metadata)."
                    ),
                    "tags": ["Dataset"],
                    "security": [],
                    "parameters": _dataset_query_parameters(),
                    "responses": {
                        "200": {
                            "description": (
                                "A downloadable JSON bundle: { metadata, files[] }."
                            ),
                            "content": {
                                "application/json": {"schema": {"type": "object"}}
                            },
                        },
                        "400": _error_response("Invalid request."),
                    },
                }
            },
            "/api/openapi.json": {
                "get": {
                    "summary": "This OpenAPI document.",
                    "tags": ["Meta"],
                    "security": [],
                    "responses": {"200": {"description": "The OpenAPI 3.0 spec."}},
                }
            },
            "/api/contributions": {
                "post": {
                    "summary": (
                        "Submit a new contribution (enters the review queue)."
                    ),
                    "tags": ["Contributions"],
                    "security": [{"ApiKeyAuth": []}, {"BearerAuth": []}],
                    "requestBody": {
                        "required": True,
                        "content": {
                            "application/json": {
                                "schema": {
                                    "$ref": "#/components/schemas/ContributionInput"
                                }
                            }
                        },
                    },
                    "responses": {
                        "201": {"description": "Contribution queued for review."},
                        "400": _error_response("Validation failed."),
                        "401": {"description": "API key required (no key presented)."},
                        "403": {"description": "Invalid API key."},
                        "429": {"description": "Rate limit exceeded."},
                    },
                },
                "get": {
                    "summary": "List contributions (filterable, paginated).",
                    "tags": ["Contributions"],
                    "security": [],
                    "parameters": [
                        {
                            "name": "status",
                            "in": "query",
                            "schema": {
                                "type": "string",
                                "enum": ["pending", "approved", "rejected"],
                            },
                        },
                        {
                            "name": "entityType",
                            "in": "query",
                            "schema": {"type": "string"},
                        },
                        {
                            "name": "action",
                            "in": "query",
                            "schema": {
                                "type": "string",
                                "enum": ["add", "edit", "flag"],
                            },
                        },
                        {
                            "name": "limit",
                            "in": "query",
                            "schema": {"type": "integer"},
                        },
                        {
                            "name": "offset",
                            "in": "query",
                            "schema": {"type": "integer"},
                        },
                    ],
                    "responses": {"200": {"description": "A page of contributions."}},
                },
            },
            "/api/contributions/{id}": {
                "get": {
                    "summary": "Get a single contribution.",
                    "tags": ["Contributions"],
                    "security": [],
                    "parameters": [_id_path_parameter()],
                    "responses": {
                        "200": {"description": "The contribution."},
                        "404": {"description": "Not found."},
                    },
                }
            },
            "/api/contributions/{id}/review": {
                "patch": {
                    "summary": "Approve or reject a contribution (moderation).",
                    "tags": ["Contributions"],
                    "security": [{"ApiKeyAuth": []}, {"BearerAuth": []}],
                    "parameters": [_id_path_parameter()],
                    "requestBody": {
                        "required": True,
                        "content": {
                            "application/json": {
                                "schema": {
                                    "type": "object",
                                    "required": ["decision"],
                                    "properties": {
                                        "decision": {
                                            "type": "string",
                                            "enum": ["approved", "rejected"],
                                        },
                                        "note": {"type": "string"},
                                    },
                                }
                            }
                        },
                    },
                    "responses": {
                        "200": {"description": "The reviewed contribution."},
                        "400": {"description": "Invalid decision."},
                        "401": {"description": "API key required."},
                        "403": {"description": "Invalid API key."},
                        "404": {"description": "Not found."},
                        "429": {"description": "Rate limit exceeded."},
                    },
                }
            },
            "/api/contributions/stats": {
                "get": {
                    "summary": "Contribution summary statistics.",
                    "tags": ["Contributions"],
                    "security": [],
                    "responses": {"200": {"description": "Aggregate counts."}},
                }
            },
            "/api/contributions/entity/{entityType}/{entityId}": {
                "get": {
                    "summary": "Approved contributions for a specific entity.",
                    "tags": ["Contributions"],
                    "security": [],
                    "parameters": [
                        {
                            "name": "entityType",
                            "in": "path",
                            "required": True,
                            "schema": {"type": "string"},
                        },
                        {
                            "name": "entityId",
                            "in": "path",
                            "required": True,
                            "schema": {"type": "string"},
                        },
                    ],
                    "responses": {"200": {"description": "Approved contributions."}},
                }
            },
            "/api/contributions/export": {
                "get": {
                    "summary": "Export all contributions as CSV.",
                    "tags": ["Contributions"],
                    "security": [],
                    "responses": {
                        "200": {
                            "description": "CSV export.",
                            "content": {"text/csv": {"schema": {"type": "string"}}},
                        }
                    },
                }
            },
        },
    }

ARG ONLYOFFICE_BASE_IMAGE=onlyoffice/documentserver:9.4.0
FROM ${ONLYOFFICE_BASE_IMAGE}

LABEL org.opencontainers.image.title="PaperEye Office" \
      org.opencontainers.image.description="ONLYOFFICE Docs Community with PaperEye read-only spreadsheet range navigation" \
      org.opencontainers.image.source="https://github.com/wangdadatao/papereye-office" \
      org.opencontainers.image.version="9.4.0-nav.1" \
      org.opencontainers.image.licenses="AGPL-3.0-only" \
      cc.dager.papereye.office.upstream="ONLYOFFICE/web-apps@9c0ca538c3b211052347df09d2a4d6781f023403" \
      cc.dager.papereye.office.version="9.4.0-nav.1"

USER root
COPY papereye/docker/apply_navigation_patch.py /tmp/papereye/apply_navigation_patch.py
RUN python3 /tmp/papereye/apply_navigation_patch.py \
    && rm -rf /tmp/papereye

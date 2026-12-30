# One rented space: Isaac Sim + Isaac Lab (NVIDIA's image), VS Code in the browser, and a virtual
# monitor in the browser. Built on this computer only; NVIDIA's image must not be handed on.
#   docker build -t cbgpu-isaac gpu-pc/isaac     (the two .deb files are checked below)
FROM nvcr.io/nvidia/isaac-lab:3.1.0
USER root
ADD --checksum=sha256:65573350b25c88141990a675d4208a0eabf11582328346b351929600388cca0d https://github.com/selkies-project/selkies/releases/download/2.3.1/selkies-2.3.1-amd64.deb /tmp/selkies.deb
ADD --checksum=sha256:e1b6f213383e0c5021ee5652a68769b99879fbdcc01cc0eac01a16967143be01 https://github.com/coder/code-server/releases/download/v4.151.0/code-server_4.151.0_amd64.deb /tmp/code-server.deb
RUN sed -i 's|http://archive.ubuntu.com|http://kr.archive.ubuntu.com|g' /etc/apt/sources.list.d/*.sources /etc/apt/sources.list 2>/dev/null; apt-get update -q && apt-get install -y -q --no-install-recommends /tmp/selkies.deb /tmp/code-server.deb \
      libgbm1 libegl1 libgl1 libglu1-mesa libvulkan1 vulkan-tools x11-utils xdg-utils xterm fonts-noto-cjk git tini less nano procps \
 && rm -rf /tmp/*.deb /var/lib/apt/lists/*
# Python support for VS Code, copied into a new person's disk at their first start.
RUN code-server --extensions-dir /opt/cbgpu/extensions --install-extension ms-python.python && chmod -R a+rX /opt/cbgpu
# Its own user number, one nobody has on the computer outside. Isaac Sim keeps its caches on the person's disk.
RUN groupadd -g 2100 student && useradd -u 2100 -g 2100 -d /home/work -M -s /bin/bash student \
 && mkdir -p /isaac-sim/kit/logs /home/work /run/space && chown 2100:2100 /home/work /run/space \
 && for d in cache data logs; do rm -rf /isaac-sim/kit/$d && ln -s /home/work/.isaac/$d /isaac-sim/kit/$d; done \
 && printf '#!/bin/sh\nexec /isaac-sim/isaac-sim.sh "$@"\n' > /usr/local/bin/isaac-sim \
 && for t in train play; do printf '#!/bin/sh\n# Isaac Lab, RSL-RL unless another library is named.\ncase " $* " in *" --rl_library"*) ;; *) set -- --rl_library rsl_rl "$@";; esac\nexec isaaclab -p /workspace/isaaclab/scripts/reinforcement_learning/%s.py "$@"\n' $t > /usr/local/bin/$t; done \
 && chmod 0755 /usr/local/bin/isaac-sim /usr/local/bin/train /usr/local/bin/play \
 && sed -i 's|</applications>|<application name="IsaacSim"><maximized>yes</maximized></application><application class="Isaac*"><maximized>yes</maximized></application></applications>|' /etc/xdg/openbox/rc.xml && grep -q IsaacSim /etc/xdg/openbox/rc.xml
COPY menu.xml /etc/xdg/openbox/menu.xml
COPY settings.json guide.md /opt/cbgpu/
COPY --chmod=0755 start.sh /opt/cbgpu/start.sh
# `pip install` goes to the person's own disk, so it is still there next time.
ENV HOME=/home/work HUB__CACHE__PATH=/home/work/.isaac/hub LANG=C.UTF-8 PIP_TARGET=/home/work/.packages PYTHONPATH=/home/work/.packages PIP_DISABLE_PIP_VERSION_CHECK=1
# Security fixes newer than NVIDIA's image. Raise the date to fetch them again.
RUN echo 2026-12-30 && apt-get update -q && apt-get install -y -q --only-upgrade dbus dbus-bin dbus-daemon dbus-session-bus-common dbus-system-bus-common dbus-x11 libdbus-1-3 login.defs passwd linux-libc-dev && rm -rf /var/lib/apt/lists/*
# The same for libraries that NVIDIA's image and code-server carry: pinned versions.
RUN PIP_TARGET= PYTHONPATH= /opt/isaaclab-venv/bin/python -m pip install -q --no-cache-dir transformers==5.25.0 huggingface-hub==2.8.0 kernels==0.19.3 \
 && d=/isaac-sim/extscache/omni.wrapp.package_explorer-2.4.5/pip_prebundle_package_explorer && rm -rf $d/semver $d/semver-3.0.4.dist-info \
 && /opt/isaaclab-venv/bin/python -m pip install -q --no-cache-dir --no-deps --target $d semver==3.2.1 && rm -rf $d/bin \
 && cd /tmp && curl -fsSLo tar.tgz https://registry.npmjs.org/tar/-/tar-8.2.3.tgz && echo "$(echo we+Kl9CewW7UKfWyucbG0RaTM19pAroyV7nb1+/nW39rv04rj3Re08IAdsSACxGDbQLWbwTDuToWT0nWVJHBeQ== | base64 -d | od -An -vtx1 | tr -d ' \n')  tar.tgz" | sha512sum -c --quiet && t=/usr/lib/code-server/lib/vscode/node_modules/tar && rm -rf $t && mkdir $t && tar -xzf tar.tgz -C $t --strip-components=1 --no-same-owner && rm tar.tgz
USER 2100:2100
WORKDIR /home/work
ENTRYPOINT ["/usr/bin/tini", "-g", "--", "/opt/cbgpu/start.sh"]

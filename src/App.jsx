import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import './App.css'

function App() {
  const [buckets, setBuckets] = useState([])
  const [allFolders, setAllFolders] = useState([])
  const [files, setFiles] = useState([])
  const [active, setActive] = useState(null)
  const [page, setPage] = useState('dashboard')
  const [search, setSearch] = useState('')
  const [selectedFolder, setSelectedFolder] = useState('')
  const [openedFolder, setOpenedFolder] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const currentBucket = buckets.find(bucket => bucket.id === active)
  const currentFolders = allFolders.filter(folder => folder.bucket_id === active)
  const currentFiles = files.filter(file =>
    currentFolders.some(folder => folder.id === file.folder_id)
  )

  useEffect(() => {
    fetchBuckets()
  }, [])

  async function fetchBuckets() {
    const { data: bucketData, error: bucketError } = await supabase
      .from('buckets').select('*').order('id')

    if (bucketError) {
      alert('Gagal mengambil bucket: ' + bucketError.message)
      return
    }

    const { data: folderData, error: folderError } = await supabase
      .from('folders').select('*')

    if (folderError) {
      alert('Gagal mengambil folder: ' + folderError.message)
      return
    }

    const { data: fileData, error: fileError } = await supabase
      .from('files').select('*').order('created_at', { ascending: false })

    if (fileError) {
      alert('Gagal mengambil file: ' + fileError.message)
      return
    }

    setBuckets(bucketData || [])
    setAllFolders(folderData || [])
    setFiles(fileData || [])

    if (bucketData?.length) {
      setActive(old =>
        bucketData.some(bucket => bucket.id === old) ? old : bucketData[0].id
      )
    } else {
      setActive(null)
    }
  }

  function openBucket(bucket) {
    setActive(bucket.id)
    setPage('buckets')
    setOpenedFolder(null)
    setSelectedFolder('')
    setSearch('')
  }

  async function uploadFile(event) {
    const file = event.target.files[0]
    if (!file || !currentBucket) return

    if (!selectedFolder) {
      alert('Pilih folder tujuan terlebih dahulu.')
      event.target.value = ''
      return
    }

    const allowedTypes = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'image/jpeg'
    ]

    if (!allowedTypes.includes(file.type)) {
      alert('Format file harus PDF, DOCX, XLSX, atau JPG.')
      event.target.value = ''
      return
    }

    if (file.size > 10 * 1024 * 1024) {
      alert('Ukuran file maksimal 10 MB.')
      event.target.value = ''
      return
    }

    setUploading(true)

    const folder = allFolders.find(item =>
      item.bucket_id === currentBucket.id && item.name === selectedFolder
    )

    if (!folder) {
      alert('Folder tidak ditemukan.')
      setUploading(false)
      event.target.value = ''
      return
    }

    const filePath = `${selectedFolder}/${Date.now()}-${file.name}`

    const { error: uploadError } = await supabase.storage
      .from(currentBucket.name).upload(filePath, file)

    if (uploadError) {
      alert('Upload gagal: ' + uploadError.message)
      setUploading(false)
      event.target.value = ''
      return
    }

    const { error: insertError } = await supabase.from('files').insert({
      folder_id: folder.id,
      name: file.name,
      storage_path: filePath,
      file_type: file.type,
      file_size: file.size
    })

    if (insertError) {
      await supabase.storage.from(currentBucket.name).remove([filePath])
      alert('Gagal menyimpan data file: ' + insertError.message)
    } else {
      alert('File berhasil diunggah!')
      await fetchBuckets()
    }

    setUploading(false)
    event.target.value = ''
  }

  async function openFile(file) {
    const newTab = window.open('', '_blank')

    const { data, error } = await supabase.storage
      .from(currentBucket.name)
      .createSignedUrl(file.storage_path, 60)

    if (error) {
      if (newTab) newTab.close()
      alert('File gagal dibuka: ' + error.message)
      return
    }

    if (newTab) newTab.location.href = data.signedUrl
    else window.location.href = data.signedUrl
  }

  async function openFileFromDashboard(file, bucket) {
    const newTab = window.open('', '_blank')

    const { data, error } = await supabase.storage
      .from(bucket.name)
      .createSignedUrl(file.storage_path, 60)

    if (error) {
      if (newTab) newTab.close()
      alert('File gagal dibuka: ' + error.message)
      return
    }

    if (newTab) newTab.location.href = data.signedUrl
    else window.location.href = data.signedUrl
  }

  async function deleteFile(file) {
    if (!window.confirm(`Yakin ingin menghapus "${file.name}"?`)) return

    setDeleting(true)

    const { error: storageError } = await supabase.storage
      .from(currentBucket.name).remove([file.storage_path])

    if (storageError) {
      alert('Gagal menghapus file Storage: ' + storageError.message)
      setDeleting(false)
      return
    }

    const { error: dbError } = await supabase
      .from('files').delete().eq('id', file.id)

    if (dbError) {
      alert('Gagal menghapus data file: ' + dbError.message)
    } else {
      alert('File berhasil dihapus.')
      await fetchBuckets()
    }

    setDeleting(false)
  }

  async function deleteBucket(bucket) {
    const confirmed = window.confirm(
      `PERINGATAN!\n\nHapus ${bucket.name} beserta seluruh file dan folder di dalamnya?`
    )

    if (!confirmed) return

    setDeleting(true)

    const folderIds = allFolders
      .filter(folder => folder.bucket_id === bucket.id)
      .map(folder => folder.id)

    const bucketFiles = files.filter(file =>
      folderIds.includes(file.folder_id)
    )

    if (bucketFiles.length) {
      const { error } = await supabase.storage
        .from(bucket.name)
        .remove(bucketFiles.map(file => file.storage_path))

      if (error) {
        alert('Gagal menghapus file Storage: ' + error.message)
        setDeleting(false)
        return
      }
    }

    const { error } = await supabase
      .from('buckets').delete().eq('id', bucket.id)

    if (error) {
      alert('Gagal menghapus bucket: ' + error.message)
      setDeleting(false)
      return
    }

    alert('Bucket dan data di dalamnya berhasil dihapus. Wadah Storage kosong masih tersimpan di Supabase.')

    setOpenedFolder(null)
    setSearch('')
    setSelectedFolder('')
    await fetchBuckets()
    setDeleting(false)
  }

  function formatFileSize(size) {
    if (!size) return '0 KB'

    return size < 1024 * 1024
      ? `${(size / 1024).toFixed(1)} KB`
      : `${(size / (1024 * 1024)).toFixed(2)} MB`
  }

  function getFolderName(folderId) {
    return allFolders.find(folder => folder.id === folderId)?.name || '-'
  }

  const filteredFolders = currentFolders.filter(folder =>
    folder.name.toLowerCase().includes(search.toLowerCase())
  )

  const filteredFiles = currentFiles.filter(file => {
    const nameMatch = file.name.toLowerCase().includes(search.toLowerCase())
    const folderMatch = openedFolder
      ? file.folder_id === openedFolder.id
      : true

    return nameMatch && folderMatch
  })

  const totalSize = files.reduce(
    (sum, file) => sum + (Number(file.file_size) || 0), 0
  )

  const recentFiles = files.slice(0, 5)

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand" onClick={() => setPage('dashboard')}>
          <span className="brand-mark">☁</span>
          <span>
            <strong>CloudNest</strong>
            <small>UNIVERSITY STORAGE</small>
          </span>
        </button>

        <div className="nav-caption">MENU UTAMA</div>

        <button
          className={`nav-link ${page === 'dashboard' ? 'selected' : ''}`}
          onClick={() => {
            setPage('dashboard')
            setOpenedFolder(null)
            setSearch('')
          }}
        >
          <span>▦</span> Dashboard
        </button>

        <button
          className={`nav-link ${page === 'buckets' ? 'selected' : ''}`}
          onClick={() => {
            setPage('buckets')
            setOpenedFolder(null)
            setSearch('')
          }}
        >
          <span>▤</span> Bucket Storage
        </button>

        <div className="sidebar-divider" />
        <div className="nav-caption">DAFTAR BUCKET</div>

        <div className="sidebar-buckets">
          {buckets.map(bucket => (
            <button
              key={bucket.id}
              className={`side-bucket ${
                page === 'buckets' && active === bucket.id ? 'selected' : ''
              }`}
              onClick={() => openBucket(bucket)}
            >
              <span className="bucket-dot">▦</span>
              <span className="side-bucket-name">{bucket.name}</span>
              <span className="side-count">
                {files.filter(file =>
                  allFolders.some(folder =>
                    folder.id === file.folder_id &&
                    folder.bucket_id === bucket.id
                  )
                ).length}
              </span>
            </button>
          ))}
        </div>

        <div className="sidebar-footer">
          <div className="footer-cloud">☁</div>
          <strong>Ruang dokumen akademik</strong>
          <p>Simpan dan kelola berkas kampus dengan lebih teratur.</p>
        </div>
      </aside>

      <main className="main-area">
        <header className="top-header">
          <div>
            <div className="eyebrow">UNIVERSITY CLOUD PLATFORM</div>
            <h1>
              {page === 'dashboard'
                ? 'Dashboard'
                : currentBucket?.name || 'Bucket Storage'}
            </h1>
          </div>

          <div className="header-status">
            <span className="status-dot" /> Sistem aktif
          </div>
        </header>

        {page === 'dashboard' ? (
          <section className="page-content">
            <div className="hero-panel">
              <div>
                <span className="hero-kicker">PUSAT PENYIMPANAN DIGITAL</span>
                <h2>
                  Semua dokumen akademik,
                  <br />lebih mudah dikelola.
                </h2>
                <p>
                  Pilih bucket untuk melihat folder dan mengelola dokumen yang tersimpan.
                </p>
                <button
                  className="primary-button"
                  onClick={() => setPage('buckets')}
                >
                  Lihat Bucket <span>→</span>
                </button>
              </div>

              <div className="hero-graphic">
                <div className="graphic-cloud">☁</div>
                <div className="graphic-card card-one">PDF</div>
                <div className="graphic-card card-two">DOC</div>
                <div className="graphic-card card-three">XLS</div>
              </div>
            </div>

            <div className="quick-upload">
  <div className="quick-upload-heading">
    <div>
      <span className="section-kicker">UNGGAH DOKUMEN</span>
      <h2>Quick Upload</h2>
      <p>Unggah dokumen langsung dari halaman Dashboard.</p>
    </div>
    <div className="quick-upload-icon">↑</div>
  </div>

  <div className="quick-upload-form">
    <select
      value={active || ''}
      onChange={e => {
        setActive(Number(e.target.value))
        setSelectedFolder('')
      }}
    >
      <option value="">Pilih Bucket</option>
      {buckets.map(bucket => (
        <option key={bucket.id} value={bucket.id}>
          {bucket.name}
        </option>
      ))}
    </select>

    <select
      value={selectedFolder}
      onChange={e => setSelectedFolder(e.target.value)}
      disabled={!currentBucket}
    >
      <option value="">Pilih Folder</option>
      {currentFolders.map(folder => (
        <option key={folder.id} value={folder.name}>
          {folder.name}
        </option>
      ))}
    </select>

    <label className="quick-upload-button">
      ↑ Pilih File
      <input
        type="file"
        accept=".pdf,.docx,.xlsx,.jpg,.jpeg"
        onChange={uploadFile}
        disabled={uploading || !currentBucket || !selectedFolder}
        hidden
      />
    </label>
  </div>

  <small>Format: PDF, DOCX, XLSX, JPG · Maksimal 10 MB</small>
</div>

            <div className="overview-grid">
              <div className="overview-card">
                <div className="overview-icon purple">▤</div>
                <span>Total Bucket</span>
                <strong>{buckets.length}</strong>
                <small>Wadah penyimpanan</small>
              </div>

              <div className="overview-card">
                <div className="overview-icon blue">▦</div>
                <span>Total Folder</span>
                <strong>{allFolders.length}</strong>
                <small>Folder terorganisasi</small>
              </div>

              <div className="overview-card">
                <div className="overview-icon green">▧</div>
                <span>Total File</span>
                <strong>{files.length}</strong>
                <small>Dokumen tersimpan</small>
              </div>

              <div className="overview-card">
                <div className="overview-icon orange">◫</div>
                <span>Total Ukuran</span>
                <strong>{formatFileSize(totalSize)}</strong>
                <small>Ukuran seluruh dokumen</small>
              </div>
            </div>

            <div className="section-title-row">
              <div>
                <span className="section-kicker">RUANG PENYIMPANAN</span>
                <h2>Bucket Anda</h2>
                <p>Pilih salah satu bucket untuk mulai mengelola dokumen.</p>
              </div>

              <button
                className="text-button"
                onClick={() => setPage('buckets')}
              >
                Lihat semua →
              </button>
            </div>

            <div className="bucket-grid">
              {buckets.map((bucket, index) => {
                const folderCount = allFolders.filter(
                  folder => folder.bucket_id === bucket.id
                ).length

                const fileCount = files.filter(file =>
                  allFolders.some(folder =>
                    folder.id === file.folder_id &&
                    folder.bucket_id === bucket.id
                  )
                ).length

                const descriptions = [
                  'Penyimpanan data mahasiswa',
                  'Penyimpanan data dosen',
                  'Penyimpanan materi perkuliahan',
                  'Dokumen administrasi',
                  'Penyimpanan arsip akademik'
                ]

                return (
                  <button
                    className="dashboard-bucket-card"
                    key={bucket.id}
                    onClick={() => openBucket(bucket)}
                  >
                    <div className={`bucket-card-icon tone-${index % 5}`}>
                      ▤
                    </div>

                    <div className="bucket-card-top">
                      <span className="bucket-type">
                        BUCKET {String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="arrow-circle">↗</span>
                    </div>

                    <h3>{bucket.name}</h3>
                    <p>{descriptions[index] || 'Penyimpanan dokumen'}</p>

                    <div className="bucket-card-meta">
                      <span>{folderCount} folder</span>
                      <span>{fileCount} file</span>
                    </div>
                  </button>
                )
              })}
            </div>

            <div className="section-title-row recent-heading">
              <div>
                <span className="section-kicker">AKTIVITAS DOKUMEN</span>
                <h2>File terbaru</h2>
                <p>Dokumen yang terakhir ditambahkan ke penyimpanan.</p>
              </div>
            </div>

            <div className="recent-list">
              {recentFiles.length ? (
                recentFiles.map(file => {
                  const folder = allFolders.find(
                    item => item.id === file.folder_id
                  )

                  const bucket = buckets.find(
                    item => item.id === folder?.bucket_id
                  )

                  return (
                    <div className="recent-row" key={file.id}>
                      <span className="recent-file-icon">▤</span>

                      <div className="recent-file-name">
                        <strong>{file.name}</strong>
                        <small>
                          {bucket?.name || 'Bucket'} · {folder?.name || 'Folder'}
                        </small>
                      </div>

                      <span className="recent-file-size">
                        {formatFileSize(file.file_size)}
                      </span>

                      <button
                        className="small-outline"
                        onClick={() => {
                          if (bucket) {
                            setActive(bucket.id)
                            setPage('buckets')
                            setOpenedFolder(folder || null)
                            openFileFromDashboard(file, bucket)
                          }
                        }}
                      >
                        Buka
                      </button>
                    </div>
                  )
                })
              ) : (
                <div className="empty-state">
                  Belum ada dokumen yang tersimpan.
                </div>
              )}
            </div>
          </section>
        ) : (
          <section className="page-content">
            <div className="bucket-toolbar">
              <div>
                <span className="section-kicker">KELOLA DOKUMEN</span>
                <h2>{currentBucket?.name || 'Pilih bucket'}</h2>
                <p>
                  {currentBucket
                    ? `${currentFolders.length} folder · ${currentFiles.length} file`
                    : 'Pilih bucket dari menu di sebelah kiri.'}
                </p>
              </div>

              <div className="toolbar-actions">
                <input
                  className="search-input"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                  placeholder="Cari folder atau nama file..."
                />

                <select
                  className="folder-select"
                  value={selectedFolder}
                  onChange={event => setSelectedFolder(event.target.value)}
                >
                  <option value="">Pilih Folder Tujuan</option>
                  {currentFolders.map(folder => (
                    <option key={folder.id} value={folder.name}>
                      {folder.name}
                    </option>
                  ))}
                </select>

                <label className="primary-button upload-control">
                  {uploading ? 'Mengunggah...' : '↑ Unggah File'}
                  <input
                    type="file"
                    accept=".pdf,.docx,.xlsx,.jpg,.jpeg"
                    onChange={uploadFile}
                    disabled={uploading}
                    hidden
                  />
                </label>
              </div>
            </div>

            {openedFolder && (
              <button
                className="back-button"
                onClick={() => {
                  setOpenedFolder(null)
                  setSearch('')
                }}
              >
                ← Kembali ke semua folder
              </button>
            )}

            {!openedFolder && (
              <>
                <div className="section-title-row compact">
                  <div>
                    <h2>Folder</h2>
                    <p>Pilih folder untuk melihat dokumen di dalamnya.</p>
                  </div>
                </div>

                <div className="folder-grid">
                  {filteredFolders.map(folder => {
                    const count = currentFiles.filter(
                      file => file.folder_id === folder.id
                    ).length

                    return (
                      <button
                        className="folder-tile"
                        key={folder.id}
                        onClick={() => setOpenedFolder(folder)}
                      >
                        <span className="folder-symbol">📁</span>
                        <span className="folder-tile-name">{folder.name}</span>
                        <small>{count} file</small>
                        <span className="folder-arrow">→</span>
                      </button>
                    )
                  })}

                  {!filteredFolders.length && (
                    <div className="empty-state">Folder tidak ditemukan.</div>
                  )}
                </div>
              </>
            )}

            <div className="section-title-row compact file-title">
              <div>
                <h2>
                  {openedFolder
                    ? `File dalam ${openedFolder.name}`
                    : 'Semua file dalam bucket'}
                </h2>
                <p>Dokumen yang tersimpan di bucket ini.</p>
              </div>
            </div>

            <div className="file-table">
              <div className="file-table-head">
                <span>NAMA FILE</span>
                <span>FOLDER</span>
                <span>UKURAN</span>
                <span>AKSI</span>
              </div>

              {filteredFiles.map(file => (
                <div className="file-table-row" key={file.id}>
                  <button
                    className="file-name-button"
                    onClick={() => openFile(file)}
                  >
                    <span className="file-symbol">▤</span>
                    <span>{file.name}</span>
                  </button>

                  <span className="muted-cell">
                    {getFolderName(file.folder_id)}
                  </span>

                  <span className="muted-cell">
                    {formatFileSize(file.file_size)}
                  </span>

                  <div className="row-actions">
                    <button
                      className="small-outline"
                      onClick={() => openFile(file)}
                    >
                      Buka
                    </button>

                    <button
                      className="delete-button"
                      onClick={() => deleteFile(file)}
                      disabled={deleting}
                      title="Hapus file"
                    >
                      ⌫
                    </button>
                  </div>
                </div>
              ))}

              {!filteredFiles.length && (
                <div className="empty-state">
                  File tidak ditemukan. Coba kata kunci lain atau pilih folder yang berbeda.
                </div>
              )}
            </div>

            {currentBucket && (
              <button
                className="delete-bucket-link"
                onClick={() => deleteBucket(currentBucket)}
                disabled={deleting}
              >
                Hapus bucket ini
              </button>
            )}
          </section>
        )}
      </main>
    </div>
  )
}

export default App